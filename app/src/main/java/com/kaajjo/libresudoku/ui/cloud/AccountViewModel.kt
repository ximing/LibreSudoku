package com.kaajjo.libresudoku.ui.cloud

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.core.cloud.CloudSyncRepository
import com.kaajjo.libresudoku.core.cloud.SyncOutcome
import com.kaajjo.libresudoku.core.cloud.SyncStrategy
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

data class AccountNotice(val resource: Int, val detail: String? = null, val success: Boolean = false)

@HiltViewModel
class AccountViewModel @Inject constructor(private val repository: CloudSyncRepository) : ViewModel() {
    val session = repository.sessionState
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var serverHealthy by mutableStateOf<Boolean?>(null)
        private set
    var editProfileDialog by mutableStateOf(false)
    var bindDialog by mutableStateOf(false)
    private val noticeChannel = Channel<AccountNotice>(Channel.BUFFERED)
    val notices = noticeChannel.receiveAsFlow()

    private fun operation(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        viewModelScope.launch {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { report(e) }
            finally { busy = false }
        }
    }

    private fun report(exception: Throwable) {
        error = exception.message.orEmpty()
        noticeChannel.trySend(AccountNotice(R.string.cloud_server_failed,
            error?.takeIf { it.isNotBlank() && it.length <= 180 && '\n' !in it }))
    }

    fun clearError() { error = null }
    fun clearServerHealth() { serverHealthy = null }
    fun oneTapLogin() = operation { repository.oneTapLogin().onFailure(::report) }
    fun authenticate(register: Boolean, username: String, password: String, nickname: String) = operation {
        val result = if (register) repository.register(username.trim(), password, nickname.trim().ifBlank { null })
            else repository.login(username.trim(), password)
        result.onFailure(::report)
    }
    fun bind(username: String, password: String) = operation {
        repository.bindCredentials(username.trim(), password).onSuccess {
            bindDialog = false
            noticeChannel.trySend(AccountNotice(R.string.cloud_bind_account, success = true))
        }.onFailure(::report)
    }
    fun updateProfile(displayName: String, avatarSeed: Int) = operation {
        repository.updateProfile(displayName.trim(), avatarSeed).onSuccess {
            editProfileDialog = false
            noticeChannel.trySend(AccountNotice(R.string.cloud_edit_profile, success = true))
        }.onFailure(::report)
    }
    fun logout() = operation { repository.logout() }
    fun testServer(url: String) = operation {
        val health = repository.checkHealth(url)
        if (health.getOrNull() == true) {
            repository.setServerBaseUrl(url).onSuccess {
                serverHealthy = true
                noticeChannel.trySend(AccountNotice(R.string.cloud_server_ok, success = true))
            }.onFailure { serverHealthy = false; report(it) }
        } else {
            serverHealthy = false
            health.exceptionOrNull()?.let(::report)
            if (health.isSuccess) noticeChannel.trySend(AccountNotice(R.string.cloud_server_failed))
        }
    }
    fun sync(strategy: SyncStrategy = SyncStrategy.AUTO) = operation {
        when (val outcome = repository.syncNow(strategy)) {
            is SyncOutcome.Synced -> noticeChannel.trySend(AccountNotice(
                if (outcome.restoredFromCloud) R.string.cloud_sync_restored else R.string.cloud_sync_success
            ))
            is SyncOutcome.Conflict -> Unit // The repository's conflict snapshot owns the decision dialog.
            is SyncOutcome.Error -> report(IllegalStateException(outcome.message))
            SyncOutcome.NotLoggedIn -> noticeChannel.trySend(AccountNotice(R.string.leaderboard_sign_in_cta))
        }
    }
}

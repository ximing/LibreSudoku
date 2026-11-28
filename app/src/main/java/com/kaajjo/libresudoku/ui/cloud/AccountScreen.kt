package com.kaajjo.libresudoku.ui.cloud

import android.text.format.DateUtils
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.core.cloud.CloudSessionState
import com.kaajjo.libresudoku.core.cloud.CloudUser
import com.kaajjo.libresudoku.core.cloud.SyncStrategy
import com.kaajjo.libresudoku.ui.components.AnimatedNavigation
import com.kaajjo.libresudoku.ui.components.GameBackdrop
import com.kaajjo.libresudoku.ui.components.GameIconPillButton
import com.kaajjo.libresudoku.ui.components.GameTopBar
import com.kaajjo.libresudoku.ui.components.TactileGameButton
import com.kaajjo.libresudoku.ui.components.TactileSurfaceCard
import com.kaajjo.libresudoku.ui.theme.tabularNumbers
import com.ramcosta.composedestinations.annotation.Destination
import com.ramcosta.composedestinations.navigation.DestinationsNavigator
import java.text.NumberFormat

@Destination(style = AnimatedNavigation::class)
@Composable
fun AccountScreen(viewModel: AccountViewModel = hiltViewModel(), navigator: DestinationsNavigator) {
    val session by viewModel.session.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val context = LocalContext.current
    var restoreDialog by rememberSaveable { mutableStateOf(false) }
    val browserTarget = viewModel.oidcBrowserTarget
    LaunchedEffect(browserTarget) {
        browserTarget?.let { target ->
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(target.authorizeUrl))) }
                .onSuccess { viewModel.browserOpened() }
                .onFailure { viewModel.browserUnavailable(target) }
        }
    }
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            val message = notice.detail ?: context.getString(notice.resource) + if (notice.success) " ✓" else ""
            snackbar.showSnackbar(message)
        }
    }
    CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onSurface) {
        GameBackdrop {
            Scaffold(
                containerColor = androidx.compose.ui.graphics.Color.Transparent,
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                topBar = {
                    GameTopBar(
                        modifier = Modifier.statusBarsPadding(),
                        title = stringResource(R.string.cloud_account_title),
                        navigationIcon = {
                            GameIconPillButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.action_cancel), { navigator.popBackStack() })
                        }
                    )
                },
                snackbarHost = { SnackbarHost(snackbar, Modifier.navigationBarsPadding()) }
            ) { padding ->
                Box(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding), contentAlignment = Alignment.TopCenter) {
                    LazyColumn(
                        modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth().imePadding().navigationBarsPadding(),
                        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        val user = session.user
                        if (user == null) {
                            item {
                                AccountCard {
                                    Icon(Icons.Rounded.CloudDone, null, Modifier.size(40.dp), tint = MaterialTheme.colorScheme.primary)
                                    Text(stringResource(if (viewModel.oidcEnabled) R.string.cloud_oidc_login_subtitle else R.string.cloud_one_tap_subtitle), style = MaterialTheme.typography.bodyLarge)
                                    AccountAction(
                                        stringResource(if (viewModel.oidcEnabled) R.string.cloud_oidc_login else R.string.cloud_one_tap_login),
                                        viewModel.busy,
                                        { if (viewModel.oidcEnabled) viewModel.startOidc() else viewModel.oneTapLogin() }
                                    ) {
                                        Icon(Icons.Rounded.Bolt, null, Modifier.size(20.dp))
                                    }
                                    if (viewModel.oidcEnabled) {
                                        FilledTonalButton(onClick = viewModel::oneTapLogin, enabled = !viewModel.busy, modifier = Modifier.fillMaxWidth()) {
                                            Text(stringResource(R.string.cloud_guest_quick_login))
                                        }
                                    }
                                }
                            }
                            item { AuthenticationCard(viewModel) }
                        } else {
                            item { ProfileCard(user, viewModel) }
                            item { SyncCard(session, viewModel, onRestore = { restoreDialog = true }) }
                            if (viewModel.error != null && viewModel.error != session.lastSyncError) item { AccountError(viewModel.error.orEmpty()) }
                            item {
                                OutlinedButton(onClick = viewModel::logout, enabled = !viewModel.busy && !session.isSyncing, modifier = Modifier.fillMaxWidth()) {
                                    Text(stringResource(R.string.cloud_logout))
                                }
                            }
                        }
                        item { ServerCard(session.serverBaseUrl, viewModel) }
                    }
                }
            }
        }
        session.user?.let { user ->
            if (viewModel.editProfileDialog) ProfileDialog(user, viewModel)
            if (viewModel.bindDialog) BindDialog(viewModel)
        }
        if (restoreDialog && session.user != null) {
            AlertDialog(
                onDismissRequest = { restoreDialog = false },
                title = { Text(stringResource(R.string.cloud_restore_now)) },
                text = { Text(stringResource(R.string.cloud_use_cloud)) },
                confirmButton = {
                    TextButton(onClick = { restoreDialog = false; viewModel.sync(SyncStrategy.FORCE_PULL) }, enabled = !viewModel.busy) {
                        Text(stringResource(R.string.cloud_restore_now))
                    }
                },
                dismissButton = { TextButton(onClick = { restoreDialog = false }) { Text(stringResource(R.string.action_cancel)) } }
            )
        }
        if (session.conflictSnapshot != null) {
            AlertDialog(
                onDismissRequest = {},
                title = { Text(stringResource(R.string.cloud_sync_conflict_title)) },
                text = { Text(stringResource(R.string.cloud_sync_conflict_desc)) },
                confirmButton = {
                    TextButton(onClick = { viewModel.sync(SyncStrategy.FORCE_PUSH) }, enabled = !viewModel.busy && !session.isSyncing) {
                        Text(stringResource(R.string.cloud_keep_local))
                    }
                },
                dismissButton = {
                    TextButton(onClick = { viewModel.sync(SyncStrategy.FORCE_PULL) }, enabled = !viewModel.busy && !session.isSyncing) {
                        Text(stringResource(R.string.cloud_use_cloud))
                    }
                }
            )
        }
    }
}

@Composable
private fun AccountCard(content: @Composable ColumnScope.() -> Unit) {
    TactileSurfaceCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp), content = content)
    }
}

@Composable
private fun AccountAction(label: String, busy: Boolean, onClick: () -> Unit, icon: @Composable () -> Unit = {}) {
    TactileGameButton(onClick, Modifier.fillMaxWidth().height(56.dp), enabled = !busy, contentPadding = PaddingValues(12.dp)) {
        if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = LocalContentColor.current) else icon()
        Text(label, Modifier.padding(start = 8.dp), fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun AuthenticationCard(viewModel: AccountViewModel) {
    var register by rememberSaveable { mutableStateOf(false) }
    var username by rememberSaveable { mutableStateOf("") }
    var nickname by rememberSaveable { mutableStateOf("") }
    // Credentials stay in the current composition rather than saved instance state.
    var password by remember { mutableStateOf("") }
    AccountCard {
        Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(false, true).forEach { option ->
                val selected = register == option
                Surface(
                    modifier = Modifier.weight(1f).clip(CircleShape).selectable(selected, role = Role.Tab, enabled = !viewModel.busy,
                        onClick = { register = option; viewModel.clearError() }),
                    shape = CircleShape,
                    color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    contentColor = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant
                ) {
                    Box(Modifier.padding(horizontal = 8.dp, vertical = 12.dp), contentAlignment = Alignment.Center) {
                        Text(stringResource(if (option) R.string.cloud_register_tab else R.string.cloud_login_tab), style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
        AccountField(stringResource(R.string.cloud_username), username, { username = it }, enabled = !viewModel.busy)
        AccountField(stringResource(R.string.cloud_password), password, { password = it }, password = true, enabled = !viewModel.busy)
        if (register) AccountField(stringResource(R.string.cloud_nickname), nickname, { nickname = it }, enabled = !viewModel.busy)
        viewModel.error?.let { AccountError(it) }
        TactileGameButton(
            onClick = { viewModel.authenticate(register, username, password, nickname) },
            modifier = Modifier.fillMaxWidth().height(56.dp),
            enabled = !viewModel.busy && username.isNotBlank() && password.isNotBlank()
        ) {
            if (viewModel.busy) CircularProgressIndicator(Modifier.size(18.dp), color = LocalContentColor.current, strokeWidth = 2.dp)
            Text(stringResource(if (register) R.string.cloud_register_tab else R.string.cloud_login_tab), Modifier.padding(horizontal = 8.dp))
        }
    }
}

@Composable
private fun ProfileCard(user: CloudUser, viewModel: AccountViewModel) {
    AccountCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            CloudPlayerAvatar(user.displayName, user.avatarSeed, size = 56.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(user.displayName, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (user.isGuest) {
                    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.secondaryContainer) {
                        Text(stringResource(R.string.cloud_guest_badge), Modifier.padding(horizontal = 10.dp, vertical = 4.dp), style = MaterialTheme.typography.labelSmall)
                    }
                } else {
                    user.username?.let { Text("@$it", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }
            IconButton(onClick = { viewModel.clearError(); viewModel.editProfileDialog = true }, enabled = !viewModel.busy) {
                Icon(Icons.Rounded.Edit, stringResource(R.string.cloud_edit_profile))
            }
        }
        if (user.oidcLinked) {
            Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer) {
                Text(stringResource(R.string.cloud_oidc_linked_badge), Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onPrimaryContainer)
            }
        } else if (viewModel.oidcEnabled) {
            Text(stringResource(R.string.cloud_oidc_bind_subtitle), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            AccountAction(stringResource(R.string.cloud_oidc_bind), viewModel.busy, { viewModel.startOidc("bind") }) {
                Icon(Icons.Rounded.Bolt, null, Modifier.size(20.dp))
            }
        }
        if (user.isGuest) {
            Surface(
                onClick = { viewModel.clearError(); viewModel.bindDialog = true },
                enabled = !viewModel.busy,
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.25f))
            ) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(stringResource(R.string.cloud_bind_account), style = MaterialTheme.typography.titleSmall)
                    Text(stringResource(R.string.cloud_bind_subtitle), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun SyncCard(session: CloudSessionState, viewModel: AccountViewModel, onRestore: () -> Unit) {
    val lastSynced = if (session.lastSyncedAtEpochMs > 0) DateUtils.getRelativeTimeSpanString(
        session.lastSyncedAtEpochMs, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS
    ).toString() else null
    AccountCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (session.isSyncing) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
            else Box(Modifier.size(8.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
            Text(stringResource(R.string.cloud_sync_title), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
            Text("v${NumberFormat.getIntegerInstance().format(session.lastSyncedRevision)}", style = MaterialTheme.typography.labelLarge.tabularNumbers(), color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Text(
            if (lastSynced == null) stringResource(R.string.cloud_never_synced) else stringResource(R.string.cloud_last_synced, lastSynced),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        if (session.pendingScoreCount > 0) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(Icons.Rounded.CloudUpload, stringResource(R.string.cloud_sync_title), Modifier.size(18.dp))
                Text(NumberFormat.getIntegerInstance().format(session.pendingScoreCount), style = MaterialTheme.typography.labelLarge.tabularNumbers())
            }
        }
        session.lastSyncError?.let { AccountError(it) }
        AccountAction(stringResource(R.string.cloud_sync_now), viewModel.busy || session.isSyncing, { viewModel.sync() }) {
            Icon(Icons.Rounded.CloudDone, null, Modifier.size(20.dp))
        }
        FilledTonalButton(onClick = onRestore, enabled = !viewModel.busy && !session.isSyncing, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.cloud_restore_now))
        }
    }
}

@Composable
private fun ServerCard(serverUrl: String, viewModel: AccountViewModel) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    var draft by rememberSaveable(serverUrl) { mutableStateOf(serverUrl) }
    AccountCard {
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = { expanded = !expanded }),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(stringResource(R.string.cloud_server_url), style = MaterialTheme.typography.titleSmall)
                Text(serverUrl, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Icon(Icons.Rounded.KeyboardArrowDown, null)
        }
        if (expanded) {
            AccountField(stringResource(R.string.cloud_server_url), draft, { draft = it; viewModel.clearServerHealth() }, enabled = !viewModel.busy, keyboardType = KeyboardType.Uri)
            viewModel.serverHealthy?.let { healthy ->
                Text(stringResource(if (healthy) R.string.cloud_server_ok else R.string.cloud_server_failed),
                    style = MaterialTheme.typography.labelLarge, color = if (healthy) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error)
            }
            FilledTonalButton(onClick = { viewModel.testServer(draft) }, enabled = !viewModel.busy && draft.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
                if (viewModel.busy) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                Text(stringResource(R.string.cloud_server_test), Modifier.padding(horizontal = 8.dp))
            }
        }
    }
}

@Composable
private fun AccountField(
    label: String, value: String, onChange: (String) -> Unit, password: Boolean = false,
    enabled: Boolean = true, keyboardType: KeyboardType = KeyboardType.Text
) {
    var visible by remember { mutableStateOf(false) }
    OutlinedTextField(
        value, onChange, Modifier.fillMaxWidth(), enabled = enabled, label = { Text(label) },
        singleLine = true, shape = RoundedCornerShape(16.dp),
        visualTransformation = if (password && !visible) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = if (password) KeyboardType.Password else keyboardType),
        trailingIcon = if (password) {{
            IconButton(onClick = { visible = !visible }) { Icon(if (visible) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility, label) }
        }} else null
    )
}

@Composable
private fun AccountError(message: String) {
    val readable = message.takeIf { it.isNotBlank() && it.length <= 180 && '\n' !in it }
    Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.errorContainer) {
        Text(readable ?: stringResource(R.string.cloud_server_failed), Modifier.fillMaxWidth().padding(12.dp),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onErrorContainer)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ProfileDialog(user: CloudUser, viewModel: AccountViewModel) {
    var name by rememberSaveable(user.id) { mutableStateOf(user.displayName) }
    var seed by rememberSaveable(user.id) { mutableIntStateOf(user.avatarSeed) }
    AlertDialog(
        onDismissRequest = { if (!viewModel.busy) viewModel.editProfileDialog = false },
        title = { Text(stringResource(R.string.cloud_edit_profile)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                AccountField(stringResource(R.string.cloud_nickname), name, { name = it }, enabled = !viewModel.busy)
                FlowRow(maxItemsInEachRow = 4, horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.selectableGroup()) {
                    repeat(8) { color ->
                        val description = "${stringResource(R.string.cloud_edit_profile)} ${color + 1}"
                        Surface(
                            modifier = Modifier.clip(CircleShape).selectable(seed == color, role = Role.RadioButton, enabled = !viewModel.busy, onClick = { seed = color })
                                .semantics { contentDescription = description },
                            shape = CircleShape,
                            border = BorderStroke(2.dp, if (seed == color) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.3f))
                        ) { CloudPlayerAvatar(name, color, size = 40.dp, modifier = Modifier.padding(4.dp)) }
                    }
                }
                viewModel.error?.let { AccountError(it) }
            }
        },
        confirmButton = {
            TextButton(onClick = { viewModel.updateProfile(name, seed) }, enabled = !viewModel.busy && name.isNotBlank()) { Text(stringResource(R.string.action_save)) }
        },
        dismissButton = { TextButton(onClick = { viewModel.editProfileDialog = false }, enabled = !viewModel.busy) { Text(stringResource(R.string.action_cancel)) } }
    )
}

@Composable
private fun BindDialog(viewModel: AccountViewModel) {
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { if (!viewModel.busy) viewModel.bindDialog = false },
        title = { Text(stringResource(R.string.cloud_bind_account)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.cloud_bind_subtitle), style = MaterialTheme.typography.bodyMedium)
                AccountField(stringResource(R.string.cloud_username), username, { username = it }, enabled = !viewModel.busy)
                AccountField(stringResource(R.string.cloud_password), password, { password = it }, password = true, enabled = !viewModel.busy)
                viewModel.error?.let { AccountError(it) }
            }
        },
        confirmButton = {
            TextButton(onClick = { viewModel.bind(username, password) }, enabled = !viewModel.busy && username.isNotBlank() && password.isNotBlank()) {
                Text(stringResource(R.string.action_save))
            }
        },
        dismissButton = { TextButton(onClick = { viewModel.bindDialog = false }, enabled = !viewModel.busy) { Text(stringResource(R.string.action_cancel)) } }
    )
}

package com.kaajjo.libresudoku.ui.more

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.rounded.GridOn
import androidx.compose.material.icons.rounded.SettingsBackupRestore
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.destinations.AboutScreenDestination
import com.kaajjo.libresudoku.destinations.BackupScreenDestination
import com.kaajjo.libresudoku.destinations.FoldersScreenDestination
import com.kaajjo.libresudoku.destinations.LearnScreenDestination
import com.kaajjo.libresudoku.destinations.SettingsCategoriesScreenDestination
import com.kaajjo.libresudoku.ui.components.AnimatedNavigation
import com.kaajjo.libresudoku.ui.components.PreferenceRow
import com.kaajjo.libresudoku.ui.components.PreferenceGroup
import com.kaajjo.libresudoku.ui.components.PreferenceGroupDivider
import com.ramcosta.composedestinations.annotation.Destination
import com.ramcosta.composedestinations.navigation.DestinationsNavigator

@Destination(style = AnimatedNavigation::class)
@Composable
fun MoreScreen(
    navigator: DestinationsNavigator
) {
    Scaffold(
        contentWindowInsets = WindowInsets.statusBars
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Surface(
                    modifier = Modifier.size(72.dp),
                    shape = RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.GridOn,
                            contentDescription = null,
                            modifier = Modifier.size(36.dp)
                        )
                    }
                }
                Text(
                    text = stringResource(R.string.app_name),
                    style = MaterialTheme.typography.headlineLarge
                )
            }

            PreferenceGroup {
                PreferenceRow(
                    title = stringResource(R.string.settings_title),
                    painter = painterResource(R.drawable.ic_settings_24),
                    onClick = { navigator.navigate(SettingsCategoriesScreenDestination()) },
                    action = { MoreNavigationChevron() }
                )
                PreferenceGroupDivider()
                PreferenceRow(
                    title = stringResource(R.string.backup_restore_title),
                    painter = rememberVectorPainter(image = Icons.Rounded.SettingsBackupRestore),
                    onClick = { navigator.navigate(BackupScreenDestination()) },
                    action = { MoreNavigationChevron() }
                )
                PreferenceGroupDivider()
                PreferenceRow(
                    title = stringResource(R.string.title_folders),
                    painter = rememberVectorPainter(Icons.Outlined.Folder),
                    onClick = { navigator.navigate(FoldersScreenDestination()) },
                    action = { MoreNavigationChevron() }
                )
            }
            PreferenceGroup {
                PreferenceRow(
                    title = stringResource(R.string.learn_screen_title),
                    painter = painterResource(R.drawable.ic_outline_help_outline_24),
                    onClick = { navigator.navigate(LearnScreenDestination()) },
                    action = { MoreNavigationChevron() }
                )
                PreferenceGroupDivider()
                PreferenceRow(
                    title = stringResource(R.string.about_title),
                    painter = painterResource(R.drawable.ic_outline_info_24),
                    onClick = { navigator.navigate(AboutScreenDestination()) },
                    action = { MoreNavigationChevron() }
                )
            }
        }
    }
}

@Composable
private fun MoreNavigationChevron() {
    Icon(
        imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
        contentDescription = null,
        tint = MaterialTheme.colorScheme.onSurfaceVariant
    )
}

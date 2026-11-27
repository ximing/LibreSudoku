package com.kaajjo.libresudoku.ui.components

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import com.kaajjo.libresudoku.R
import com.kaajjo.libresudoku.ui.theme.LibreSudokuTheme
import com.kaajjo.libresudoku.ui.util.LightDarkPreview

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun PreferenceRow(
    modifier: Modifier = Modifier,
    title: String,
    painter: Painter? = null,
    onClick: () -> Unit = { },
    onLongClick: (() -> Unit)? = null,
    subtitle: String? = null,
    enabled: Boolean = true,
    action: @Composable (() -> Unit)? = null,
    shape: Shape = RoundedCornerShape(0.dp),
    showIconContainer: Boolean = true
) {
    val height = if (subtitle != null) 72.dp else 60.dp
    val contentAlpha = if (enabled) 1f else 0.38f

    val titleStyle = MaterialTheme.typography.titleMedium.copy(
        color = MaterialTheme.colorScheme.onSurface.copy(alpha = contentAlpha)
    )
    val subtitleTextStyle = MaterialTheme.typography.bodyMedium.copy(
        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = contentAlpha),
    )

    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = height)
            .clip(shape)
            .combinedClickable(
                onLongClick = onLongClick,
                onClick = onClick,
                enabled = enabled
            )
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (painter != null) {
            Box(Modifier.padding(start = 16.dp, end = 14.dp)) {
                if (showIconContainer) {
                    Surface(
                        modifier = Modifier.size(38.dp),
                        shape = MaterialTheme.shapes.small,
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        contentColor = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = contentAlpha)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(painter = painter, contentDescription = null, modifier = Modifier.size(22.dp))
                        }
                    }
                } else {
                    Icon(
                        painter = painter,
                        contentDescription = null,
                        modifier = Modifier.size(24.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = contentAlpha)
                    )
                }
            }
        }
        Column(
            Modifier
                .padding(start = if (painter != null) 0.dp else 16.dp, end = 16.dp)
                .weight(1f),
        ) {
            Text(
                text = title,
                style = titleStyle
            )
            if (subtitle != null) {
                Text(
                    modifier = Modifier.padding(top = 4.dp),
                    text = subtitle,
                    style = subtitleTextStyle
                )
            }
        }
        if (action != null) {
            Box(
                Modifier
                    .widthIn(min = 56.dp)
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center
            ) {
                action()
            }
        }
    }
}

/**
 * Rounded settings section. Place [PreferenceGroupDivider] between rows so callers can
 * choose which items belong together, including conditional rows and custom content.
 */
@Composable
fun PreferenceGroup(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow
    ) {
        Column(content = content)
    }
}

@Composable
fun PreferenceGroupDivider(modifier: Modifier = Modifier) {
    HorizontalDivider(
        modifier = modifier.padding(horizontal = 16.dp),
        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)
    )
}

@Composable
fun PreferenceRowSwitch(
    modifier: Modifier = Modifier,
    title: String,
    checked: Boolean,
    painter: Painter? = null,
    onClick: () -> Unit = { },
    subtitle: String? = null,
    enabled: Boolean = true
) {

    PreferenceRow(
        modifier = modifier,
        title = title,
        painter = painter,
        onClick = onClick,
        subtitle = subtitle,
        action = {
            Switch(
                checked = checked,
                onCheckedChange = { onClick() },
                enabled = enabled
            )
        },
        enabled = enabled
    )
}


@LightDarkPreview
@Composable
private fun PreferenceRowPreview() {
    LibreSudokuTheme {
        Surface {
            PreferenceGroup(Modifier.padding(16.dp)) {
                PreferenceRow(
                    title = "Preference row title",
                    subtitle = "Preference summary"
                )
                PreferenceGroupDivider()
                PreferenceRow(
                    title = "Preference row with icon",
                    subtitle = "Preference with icon",
                    painter = painterResource(R.drawable.ic_settings_24)
                )
            }
        }
    }
}

@LightDarkPreview
@Composable
private fun PreferenceRowSwitchPreview() {
    LibreSudokuTheme {
        Surface {
            Column {
                PreferenceRowSwitch(
                    title = "Preference row with switch",
                    subtitle = "Preference summary",
                    onClick = { },
                    checked = false
                )
                PreferenceRowSwitch(
                    title = "Preference row with switch and icon",
                    subtitle = "Preference summary",
                    painter = painterResource(R.drawable.ic_settings_24),
                    onClick = { },
                    checked = false
                )
                PreferenceRowSwitch(
                    title = "Preference row with switch",
                    subtitle = "Preference summary",
                    onClick = { },
                    checked = true
                )
                PreferenceRowSwitch(
                    title = "Preference row with switch and icon",
                    subtitle = "Preference summary",
                    painter = painterResource(R.drawable.ic_settings_24),
                    onClick = { },
                    checked = true
                )
            }
        }
    }
}

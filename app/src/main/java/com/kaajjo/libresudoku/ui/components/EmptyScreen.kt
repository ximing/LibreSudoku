package com.kaajjo.libresudoku.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.kaajjo.libresudoku.ui.theme.LibreSudokuTheme
import com.kaajjo.libresudoku.ui.util.LightDarkPreview

@Composable
fun EmptyScreen(
    text: String,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit = { }
) {
    val emptyFace by remember {
        mutableStateOf(
            listOf(
                "Σ(ಠ_ಠ)",
                "(･Д･。",
                "(っ˘̩╭╮˘̩)っ",
                "ಥ_ಥ"
            ).random()
        )
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 32.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Surface(
            shape = MaterialTheme.shapes.extraLarge,
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            contentColor = MaterialTheme.colorScheme.onSurfaceVariant
        ) {
            Box(
                modifier = Modifier.sizeIn(minWidth = 104.dp, minHeight = 104.dp)
                    .padding(20.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(text = emptyFace, style = MaterialTheme.typography.headlineSmall)
            }
        }
        Text(
            modifier = Modifier.padding(top = 24.dp, bottom = 16.dp),
            text = text,
            textAlign = TextAlign.Center,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        ProvideTextStyle(
            MaterialTheme.typography.bodyMedium.copy(color = MaterialTheme.colorScheme.onSurfaceVariant)
        ) {
            content()
        }
    }
}

@LightDarkPreview
@Composable
private fun EmptyScreenPreview() {
    LibreSudokuTheme {
        Surface {
            EmptyScreen("There is so empty...")
        }
    }
}

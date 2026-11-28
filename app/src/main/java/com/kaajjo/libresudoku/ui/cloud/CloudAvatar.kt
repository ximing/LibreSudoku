package com.kaajjo.libresudoku.ui.cloud

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs

private val avatarPalette = listOf(
    Color(0xFFC58D79), Color(0xFF8DA98F), Color(0xFF8C9EBB), Color(0xFFAB8CA8),
    Color(0xFFC6A363), Color(0xFF79AAA5), Color(0xFFC48E9A), Color(0xFF9291B8)
)

@Composable
fun CloudPlayerAvatar(displayName: String, avatarSeed: Int, size: Dp = 44.dp, modifier: Modifier = Modifier) {
    val tone = avatarPalette[(abs(avatarSeed.toLong()) % avatarPalette.size).toInt()]
    val base = lerp(tone, MaterialTheme.colorScheme.surface, 0.12f)
    val ink = if (base.luminance() > 0.18f) Color(0xFF202029) else Color.White
    val name = displayName.trim()
    val initial = if (name.isEmpty()) "?" else name.substring(0, name.offsetByCodePoints(0, 1)).uppercase()
    Box(
        modifier = modifier.size(size)
            .shadow(2.dp, CircleShape).clip(CircleShape)
            .background(Brush.verticalGradient(listOf(lerp(base, Color.White, 0.18f), lerp(base, Color.Black, 0.12f))))
            .border(1.dp, Color.White.copy(alpha = 0.4f), CircleShape)
            .clearAndSetSemantics { contentDescription = displayName },
        contentAlignment = Alignment.Center
    ) {
        Text(initial, color = ink, fontSize = (size.value * 0.4f).sp, lineHeight = (size.value * 0.5f).sp, fontWeight = FontWeight.Bold)
    }
}

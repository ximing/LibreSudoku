package com.kaajjo.libresudoku.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

// The platform family keeps native glyph fallback and the same hierarchy in every locale.
val Typography = Typography(
    displayLarge = expressiveStyle(57, 64, FontWeight.Bold, -0.25f),
    displayMedium = expressiveStyle(45, 52, FontWeight.Bold),
    displaySmall = expressiveStyle(36, 44, FontWeight.SemiBold),
    headlineLarge = expressiveStyle(32, 40, FontWeight.SemiBold),
    headlineMedium = expressiveStyle(28, 36, FontWeight.SemiBold),
    headlineSmall = expressiveStyle(24, 32, FontWeight.SemiBold),
    titleLarge = expressiveStyle(22, 28, FontWeight.SemiBold),
    titleMedium = expressiveStyle(16, 24, FontWeight.SemiBold, 0.15f),
    titleSmall = expressiveStyle(14, 20, FontWeight.SemiBold, 0.1f),
    bodyLarge = expressiveStyle(16, 24, FontWeight.Normal, 0.25f),
    bodyMedium = expressiveStyle(14, 20, FontWeight.Normal, 0.25f),
    bodySmall = expressiveStyle(12, 16, FontWeight.Normal, 0.2f),
    labelLarge = expressiveStyle(14, 20, FontWeight.Medium, 0.1f),
    labelMedium = expressiveStyle(12, 16, FontWeight.Medium, 0.25f),
    labelSmall = expressiveStyle(11, 16, FontWeight.Medium, 0.25f)
)

/** Apply to timers, counters and statistics while retaining their typography role. */
fun TextStyle.tabularNumbers(): TextStyle = copy(
    fontFeatureSettings = listOfNotNull(fontFeatureSettings, "tnum")
        .filter { it.isNotBlank() }
        .distinct()
        .joinToString(", ")
)

/** A feature-only style that can be merged into any text style. */
val TabularTextStyle: TextStyle = TextStyle(fontFeatureSettings = "tnum")

private fun expressiveStyle(
    size: Int,
    lineHeight: Int,
    weight: FontWeight,
    letterSpacing: Float = 0f
) = TextStyle(
    fontFamily = FontFamily.Default,
    fontWeight = weight,
    fontSize = size.sp,
    lineHeight = lineHeight.sp,
    letterSpacing = letterSpacing.sp
)

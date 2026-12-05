// Nexus Design — Jetpack Compose reference: floating glass search bar over content.
// Glass via Kyant0/AndroidLiquidGlass ("backdrop", Apache-2.0): blur/vibrancy need API 31, lens API 33.
// Below API 31 the effects are skipped by the library, so we draw a solid tinted surface ourselves.
// Signatures follow AndroidLiquidGlass source at commit e09a0cb (drawBackdrop(backdrop, shape: () -> Shape, effects)).
// Status: UNTESTED (authored without Android tooling). Pin the library version and re-check its README.

package design.nexus.reference

import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy

// Token mapping (tokens/nexus.tokens.json): label, textSecondary (AA), glass solid fallback.
private val LabelLight = Color(0xFF000000)
private val LabelDark = Color(0xFFFFFFFF)
private val SecondaryLight = Color(0xC73C3C43) // rgba(60,60,67,0.78)
private val SecondaryDark = Color(0xA3EBEBF5)  // rgba(235,235,245,0.64)
private val SolidLight = Color(0xF7F6F6F8)
private val SolidDark = Color(0xF71E1E20)

@Composable
fun NexusGlassScreen(content: @Composable (Modifier) -> Unit, searchIcon: Int, micIcon: Int) {
    val backdrop = rememberLayerBackdrop()
    val dark = isSystemInDarkTheme()
    val density = LocalDensity.current
    Box(Modifier.fillMaxSize()) {
        content(Modifier.fillMaxSize().layerBackdrop(backdrop))

        val shape = RoundedCornerShape(percent = 50)
        val glass = if (Build.VERSION.SDK_INT >= 31) {
            Modifier.drawBackdrop(
                backdrop = backdrop,
                shape = { shape },
                effects = {
                    vibrancy()
                    blur(with(density) { 4.dp.toPx() })
                    if (Build.VERSION.SDK_INT >= 33) {
                        lens(
                            refractionHeight = with(density) { 16.dp.toPx() },
                            refractionAmount = with(density) { 24.dp.toPx() },
                        )
                    }
                },
            )
        } else {
            Modifier.background(if (dark) SolidDark else SolidLight, shape)
        }

        Row(
            Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(horizontal = 12.dp, vertical = 12.dp)
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .then(glass)
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val secondary = if (dark) SecondaryDark else SecondaryLight
            Icon(painterResource(searchIcon), contentDescription = null, tint = secondary, modifier = Modifier.size(22.dp))
            Text(
                "Search Maps",
                style = TextStyle(fontSize = 17.sp, lineHeight = 22.sp, color = secondary),
                modifier = Modifier.weight(1f),
            )
            Icon(
                painterResource(micIcon), contentDescription = null, tint = secondary,
                modifier = Modifier.size(48.dp).padding(12.dp).semantics { contentDescription = "Dictate" },
            )
        }
    }
}

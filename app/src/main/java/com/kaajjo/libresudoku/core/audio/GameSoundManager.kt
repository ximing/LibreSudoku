package com.kaajjo.libresudoku.core.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import com.kaajjo.libresudoku.R
import java.util.EnumMap

enum class GameSoundEffect {
    PLACE, DRAFT, ERASE, MISTAKE, UNIT_COMPLETE, VICTORY
}

/** Best-effort, lazy tabletop audio. Callers honour the user's sound-effects preference. */
class GameSoundManager(context: Context) {
    private val applicationContext = context.applicationContext
    private val lock = Any()
    private var pool: SoundPool? = null
    private var initializationAttempted = false
    private val soundIds = EnumMap<GameSoundEffect, Int>(GameSoundEffect::class.java)
    private val loadedIds = mutableSetOf<Int>()

    /** Never blocks waiting for decoding; a not-yet-loaded or unavailable sample is silent. */
    fun play(effect: GameSoundEffect): Unit = synchronized(lock) {
        try {
            val sounds = pool ?: initializeLocked() ?: return@synchronized
            val soundId = soundIds[effect] ?: return@synchronized
            if (soundId !in loadedIds) return@synchronized
            val volume = when (effect) {
                GameSoundEffect.PLACE -> 0.62f
                GameSoundEffect.DRAFT -> 0.55f
                GameSoundEffect.ERASE -> 0.56f
                GameSoundEffect.MISTAKE -> 0.58f
                GameSoundEffect.UNIT_COMPLETE -> 0.68f
                GameSoundEffect.VICTORY -> 0.76f
            }
            sounds.play(
                soundId, volume, volume,
                if (effect == GameSoundEffect.VICTORY || effect == GameSoundEffect.UNIT_COMPLETE) 2 else 1,
                0, 1f
            )
            Unit
        } catch (_: Exception) {
            disposeLocked()
        } catch (_: LinkageError) {
            // Devices/tests without the native audio backend must still be playable.
            disposeLocked()
        }
    }

    /** Idempotent; a later play call may initialise a fresh pool. */
    fun release(): Unit = synchronized(lock) {
        disposeLocked()
        initializationAttempted = false
    }

    private fun initializeLocked(): SoundPool? {
        if (initializationAttempted) return null
        initializationAttempted = true
        val sounds = SoundPool.Builder()
            .setMaxStreams(4)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            .build()
        pool = sounds
        sounds.setOnLoadCompleteListener { completedPool, sampleId, status ->
            synchronized(lock) {
                // Ignore callbacks from a released pool, even if IDs are later reused.
                if (pool === completedPool && status == 0) loadedIds.add(sampleId)
            }
        }
        GameSoundEffect.entries.forEach { effect ->
            val resource = when (effect) {
                GameSoundEffect.PLACE -> R.raw.sfx_place
                GameSoundEffect.DRAFT -> R.raw.sfx_draft
                GameSoundEffect.ERASE -> R.raw.sfx_erase
                GameSoundEffect.MISTAKE -> R.raw.sfx_mistake
                GameSoundEffect.UNIT_COMPLETE -> R.raw.sfx_unit_complete
                GameSoundEffect.VICTORY -> R.raw.sfx_victory
            }
            val id = sounds.load(applicationContext, resource, 1)
            if (id != 0) soundIds[effect] = id
        }
        return sounds
    }

    private fun disposeLocked() {
        val previous = pool
        pool = null
        soundIds.clear()
        loadedIds.clear()
        runCatching { previous?.setOnLoadCompleteListener(null) }
        runCatching { previous?.release() }
    }
}

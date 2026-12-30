'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  acquireHostTabLock,
  HostSession,
  HostSessionOptions,
  installBeforeUnloadGuard,
  requestWakeLock,
} from './HostSession'
import type { Side } from '../engine/types'

export interface UseHostSessionResult {
  session: HostSession | null
  hostView: ReturnType<HostSession['getHostView']>
  hostPlayerView: ReturnType<HostSession['getHostPlayerView']>
  ready: boolean
  locked: boolean
  error: string | null
  joinAsPlayer: (name: string) => boolean
  submitPlayerAnswer: (promptId: string, text: string) => boolean
  voteAsPlayer: (battleId: string, choice: Side) => boolean
  startGame: () => boolean
  finishAnsweringNow: () => boolean
  skipReveal: () => boolean
  advanceRound: () => boolean
  playAgain: () => boolean
  endRoom: () => Promise<void>
}

export function useHostSession(options: HostSessionOptions = {}): UseHostSessionResult {
  const optionsRef = useRef(options)
  const sessionRef = useRef<HostSession | null>(null)
  const [session, setSession] = useState<HostSession | null>(null)
  const lockReleaseRef = useRef<(() => void) | null>(null)
  const snapshotRef = useRef<{
    session: HostSession | null
    hostView: ReturnType<HostSession['getHostView']>
    hostPlayerView: ReturnType<HostSession['getHostPlayerView']>
    ready: boolean
  }>({ session: null, hostView: null, hostPlayerView: null, ready: false })
  const [locked, setLocked] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let wakeLock: WakeLockSentinel | null = null
    const removeUnload = installBeforeUnloadGuard()
    const requestScreenWake = () => {
      void requestWakeLock().then(lock => {
        if (cancelled) {
          void lock?.release()
          return
        }
        wakeLock = lock
      })
    }
    requestScreenWake()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') requestScreenWake()
    }
    document.addEventListener('visibilitychange', onVisibility)
    const lockTimer = window.setTimeout(() => {
      void acquireHostTabLock().then(release => {
        if (cancelled) {
          release?.()
          return
        }
        if (!release) {
          setLocked(true)
          return
        }
        lockReleaseRef.current = release
        const session = new HostSession(optionsRef.current)
        sessionRef.current = session
        setSession(session)
        void session.connect().catch(connectionError => {
          lockReleaseRef.current?.()
          lockReleaseRef.current = null
          void session.disconnect()
          setError(connectionError instanceof Error ? connectionError.message : 'Unable to create room')
        })
      }).catch(lockError => {
        if (!cancelled) {
          setError(lockError instanceof Error ? lockError.message : 'Unable to reserve the host tab')
        }
      })
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(lockTimer)
      removeUnload()
      document.removeEventListener('visibilitychange', onVisibility)
      void wakeLock?.release()
      lockReleaseRef.current?.()
      lockReleaseRef.current = null
      void sessionRef.current?.disconnect()
      sessionRef.current = null
    }
  }, [])

  const subscribe = (listener: () => void) =>
    session?.subscribe(listener) ?? (() => undefined)
  const getSnapshot = () => {
    const hostView = session?.getHostView() ?? null
    const hostPlayerView = session?.getHostPlayerView() ?? null
    const ready = Boolean(session?.ready)
    const previous = snapshotRef.current
    if (
      previous.session === session
      && previous.hostView === hostView
      && previous.hostPlayerView === hostPlayerView
      && previous.ready === ready
    ) {
      return previous
    }

    const snapshot = { session, hostView, hostPlayerView, ready }
    snapshotRef.current = snapshot
    return snapshot
  }
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  return {
    session,
    hostView: snapshot.hostView,
    hostPlayerView: snapshot.hostPlayerView,
    ready: snapshot.ready,
    locked,
    error: error ?? session?.error ?? null,
    joinAsPlayer: name => session?.joinAsPlayer(name) ?? false,
    submitPlayerAnswer: (promptId, text) => session?.submitPlayerAnswer(promptId, text) ?? false,
    voteAsPlayer: (battleId, choice) => session?.voteAsPlayer(battleId, choice) ?? false,
    startGame: () => session?.startGame() ?? false,
    finishAnsweringNow: () => session?.finishAnsweringNow() ?? false,
    skipReveal: () => session?.skipReveal() ?? false,
    advanceRound: () => session?.advanceRound() ?? false,
    playAgain: () => session?.playAgain() ?? false,
    endRoom: async () => session?.endRoom(),
  }
}

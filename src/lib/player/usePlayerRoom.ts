'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { PlayerView, Side } from '../engine/types'
import {
  HostMessageSchema,
  HostMessage,
  normalizeName,
  PROTOCOL_VERSION,
  PlayerMessage,
} from '../transport/protocol'
import { joinPlayerRoom, parseHostId } from '../transport/trystero'
import type { MessageAction } from 'trystero'
import { DEFAULT_DRINK_AVATAR, isDrinkAvatarId, type DrinkAvatarId } from '../avatars'

export type PlayerConnectionStatus =
  | 'connecting'
  | 'waiting'
  | 'connected'
  | 'connection_error'
  | 'host_lost'
  | 'rejected'
  | 'invalid_room'

export interface PlayerRoomState {
  view: PlayerView | null
  connectionStatus: PlayerConnectionStatus
  rejection: { code: string; message: string } | null
  localError: string | null
  clockOffset: number
  submitAnswer: (promptId: string, text: string) => Promise<boolean>
  vote: (battleId: string, choice: Side) => Promise<boolean>
  resync: () => Promise<void>
  leave: () => Promise<void>
}

export type PlayerRoomSnapshot = Pick<
  PlayerRoomState,
  'view' | 'connectionStatus' | 'rejection' | 'localError' | 'clockOffset'
>

export function getRoomSnapshotForRoom(
  roomId: string | null,
  stateRoomId: string | null,
  snapshot: PlayerRoomSnapshot,
): PlayerRoomSnapshot {
  if (roomId === stateRoomId) return snapshot
  return {
    view: null,
    connectionStatus: roomId ? 'connecting' : 'invalid_room',
    rejection: null,
    localError: null,
    clockOffset: 0,
  }
}

export function resolveInitialAvatarId(
  initialAvatarId: DrinkAvatarId | undefined,
  savedAvatar: string | null,
): DrinkAvatarId {
  if (initialAvatarId) return initialAvatarId
  return isDrinkAvatarId(savedAvatar) ? savedAvatar : DEFAULT_DRINK_AVATAR
}

export function usePlayerRoom(
  roomId: string | null,
  initialName = '',
  initialAvatarId?: DrinkAvatarId,
): PlayerRoomState {
  const [view, setView] = useState<PlayerView | null>(null)
  const [connectionStatus, setConnectionStatus] =
    useState<PlayerConnectionStatus>(roomId ? 'connecting' : 'invalid_room')
  const [rejection, setRejection] = useState<{ code: string; message: string } | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [clockOffset, setClockOffset] = useState(0)
  const [stateRoomId, setStateRoomId] = useState(roomId)

  const roomRef = useRef<ReturnType<typeof joinPlayerRoom> | null>(null)
  const hostActionRef = useRef<MessageAction<HostMessage> | null>(null)
  const playerActionRef = useRef<MessageAction<PlayerMessage> | null>(null)
  const hostIdRef = useRef<string | null>(null)
  const nameRef = useRef(initialName)
  const avatarIdRef = useRef<DrinkAvatarId>(initialAvatarId ?? DEFAULT_DRINK_AVATAR)
  const retryRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const listenersRef = useRef<Array<() => void>>([])
  const acceptedRef = useRef(false)
  const viewRef = useRef<PlayerView | null>(null)

  const storageKey = roomId ? `siplash:name:${roomId}` : 'siplash:name'

  const sendToHost = useCallback(async (
    message: PlayerMessage,
    quiet = false,
  ): Promise<boolean> => {
    if (!hostIdRef.current || !playerActionRef.current) return false
    try {
      await playerActionRef.current.send(message, { target: hostIdRef.current })
      if (!quiet) setLocalError(null)
      return true
    } catch {
      if (!quiet) setLocalError('Could not reach the host. Please try again.')
      return false
    }
  }, [])

  const hello = useCallback(async () => {
    if (!hostIdRef.current || !playerActionRef.current) return
    await sendToHost({
      type: 'hello',
      protocol: PROTOCOL_VERSION,
      name: nameRef.current,
      avatarId: avatarIdRef.current,
    }, true)
  }, [sendToHost])

  const stopRetry = useCallback(() => {
    if (retryRef.current) clearInterval(retryRef.current)
    retryRef.current = null
  }, [])

  const resync = useCallback(async () => {
    await hello()
  }, [hello])

  useEffect(() => {
    setStateRoomId(roomId)
    setView(null)
    setConnectionStatus(roomId ? 'connecting' : 'invalid_room')
    setRejection(null)
    setLocalError(null)
    setClockOffset(0)
    acceptedRef.current = false
    viewRef.current = null

    if (!roomId) {
      return
    }
    let cancelled = false
    let hostId: string
    try {
      hostId = parseHostId(roomId)
    } catch {
      setConnectionStatus('invalid_room')
      return
    }
    hostIdRef.current = hostId

    try {
      const stored = typeof localStorage !== 'undefined'
        ? localStorage.getItem(storageKey)
        : null
      nameRef.current = normalizeName(initialName || stored || '')
      const savedAvatar = typeof localStorage !== 'undefined'
        ? localStorage.getItem(`siplash:avatar:${roomId}`)
        : null
      avatarIdRef.current = resolveInitialAvatarId(initialAvatarId, savedAvatar)
    } catch {
      nameRef.current = normalizeName(initialName)
      avatarIdRef.current = resolveInitialAvatarId(initialAvatarId, null)
    }

    let room: ReturnType<typeof joinPlayerRoom>
    try {
      room = joinPlayerRoom(roomId)
    } catch (error) {
      const errorTimer = window.setTimeout(() => {
        if (cancelled) return
        setConnectionStatus('connection_error')
        setLocalError(error instanceof Error
          ? `Could not start the peer connection: ${error.message}`
          : 'Could not start the peer connection.')
      }, 0)
      return () => {
        cancelled = true
        clearTimeout(errorTimer)
      }
    }
    roomRef.current = room
    const hostAction = room.makeAction<HostMessage>('host', { roles: ['admin'] })
    const playerAction = room.makeAction<PlayerMessage>('player')
    hostActionRef.current = hostAction
    playerActionRef.current = playerAction

    const connectionTimeout = setTimeout(() => {
      if (acceptedRef.current) return
      setConnectionStatus('connection_error')
      setLocalError(window.isSecureContext
        ? 'Still looking for the host. Keep the host stage open and join with its latest QR/link. If it still cannot connect, try an HTTPS deployment and check that both devices have internet access.'
        : 'This device opened the game over local HTTP. Mobile browsers may block WebRTC there; try the same invite on an HTTPS deployment.')
    }, 12_000)

    listenersRef.current.push(
      hostAction.onMessage((raw, context) => {
        if (cancelled || context.userId !== hostId) return
        const parsed = HostMessageSchema.safeParse(raw)
        if (!parsed.success) return
        const message = parsed.data
        if (message.type === 'snapshot') {
          const snapshot = message as typeof message & { view: PlayerView }
          if (!snapshot.view || typeof snapshot.view !== 'object') return
          if (viewRef.current && snapshot.revision < viewRef.current.revision) return
          acceptedRef.current = true
          clearTimeout(connectionTimeout)
          stopRetry()
          setClockOffset(snapshot.hostNow - Date.now())
          setView(snapshot.view)
          viewRef.current = snapshot.view
          setConnectionStatus('connected')
          setRejection(null)
          setLocalError(null)
          try {
            localStorage.setItem(storageKey, nameRef.current)
          } catch {
            // Storage is optional.
          }
        } else if (message.type === 'rejected') {
          clearTimeout(connectionTimeout)
          stopRetry()
          acceptedRef.current = false
          setRejection({ code: message.code, message: message.message })
          setConnectionStatus('rejected')
        } else if (message.type === 'action_error') {
          setLocalError(message.message)
        }
      }),
      room.onUserJoin(context => {
        if (cancelled || context.userId !== hostId) return
        setConnectionStatus('waiting')
        setRejection(null)
        setLocalError(null)
        void hello()
      }),
      room.onUserLeave(context => {
        if (cancelled || context.userId !== hostId) return
        acceptedRef.current = false
        viewRef.current = null
        setView(null)
        stopRetry()
        setConnectionStatus('host_lost')
        setClockOffset(0)
      }),
      room.onError(error => {
        if (cancelled) return
        if (error.code === 'room-full') {
          clearTimeout(connectionTimeout)
          stopRetry()
          acceptedRef.current = false
          setRejection({ code: 'room_full', message: 'This room is full.' })
          setConnectionStatus('rejected')
          return
        }

        const messages: Record<string, string> = {
          'relay-failed': 'Could not reach the relay. Check your internet connection and try again.',
          'peer-connect-failed': 'Could not connect to the host. Make sure the host stage is open and try again.',
        }
        setConnectionStatus('connection_error')
        setLocalError(messages[error.code] ?? 'A connection error occurred. Please try again.')
      }),
    )

    void hello()
    retryRef.current = setInterval(() => {
      if (!acceptedRef.current) void hello()
    }, 1500)

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && acceptedRef.current) void hello()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      clearTimeout(connectionTimeout)
      stopRetry()
      document.removeEventListener('visibilitychange', onVisibility)
      for (const unsubscribe of listenersRef.current) unsubscribe()
      listenersRef.current = []
      hostActionRef.current = null
      playerActionRef.current = null
      hostIdRef.current = null
      void room.leave()
      roomRef.current = null
    }
  }, [roomId, storageKey, initialName, initialAvatarId, hello, stopRetry])

  const submitAnswer = useCallback(async (promptId: string, text: string) =>
    sendToHost({ type: 'submit_answer', promptId, text }),
  [sendToHost])

  const vote = useCallback(async (battleId: string, choice: Side) =>
    sendToHost({ type: 'vote', battleId, choice }),
  [sendToHost])

  const leave = useCallback(async () => {
    stopRetry()
    if (roomRef.current) await roomRef.current.leave()
  }, [stopRetry])

  const snapshot = getRoomSnapshotForRoom(roomId, stateRoomId, {
    view,
    connectionStatus,
    rejection,
    localError,
    clockOffset,
  })

  return {
    ...snapshot,
    submitAnswer,
    vote,
    resync,
    leave,
  }
}

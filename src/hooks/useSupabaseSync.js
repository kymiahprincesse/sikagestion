import { useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabaseClient'
import { connectionManager } from '../lib/connectionManager'

export const useSupabaseSync = () => {
  const [state, setState] = useState({
    isConnected: false,
    isChecking: true,
    lastCheck: null,
    error: null,
    isOnline: navigator.onLine,
    pendingOperations: 0,
    reconnectAttempts: 0,
    isReconnecting: false
  })

  const isMountedRef = useRef(true)
  const safeSetState = useCallback((updater) => {
    if (isMountedRef.current) setState(updater)
  }, [])

  const verifyConnection = useCallback(async () => {
    safeSetState(s => ({ ...s, isChecking: true }))
    try {
      const connected = await connectionManager.checkConnection()
      safeSetState(s => ({
        ...s,
        isConnected: connected,
        lastCheck: new Date().toISOString(),
        error: connected ? null : 'Connexion Supabase indisponible',
        isChecking: false
      }))
      return connected
    } catch (err) {
      safeSetState(s => ({
        ...s,
        isConnected: false,
        error: err.message,
        isChecking: false
      }))
      return false
    }
  }, [safeSetState])

  useEffect(() => {
    isMountedRef.current = true
    const current = connectionManager.getState()
    safeSetState(s => ({
      ...s,
      isConnected: current.isSupabaseConnected,
      isOnline: current.isOnline,
      pendingOperations: current.pendingOperations,
      reconnectAttempts: current.reconnectAttempts,
      isReconnecting: current.isReconnecting,
      isChecking: false,
      lastCheck: current.isSupabaseConnected ? new Date().toISOString() : s.lastCheck
    }))

    const unsubscribe = connectionManager.subscribe((managerState) => {
      safeSetState(s => ({
        ...s,
        isConnected: managerState.isSupabaseConnected,
        isOnline: managerState.isOnline,
        pendingOperations: managerState.pendingOperations,
        reconnectAttempts: managerState.reconnectAttempts,
        isReconnecting: managerState.isReconnecting,
        isChecking: false,
        error: managerState.isSupabaseConnected ? null : s.error,
        lastCheck: managerState.isSupabaseConnected ? new Date().toISOString() : s.lastCheck
      }))
    })

    return () => {
      isMountedRef.current = false
      unsubscribe()
    }
  }, [safeSetState])

  return {
    ...state,
    refresh: verifyConnection,
    forceReconnect: useCallback(() => connectionManager.forceReconnect(), []),
    supabase
  }
}

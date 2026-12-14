'use client';

import type {
  ClientToServerEvents,
  DockerStatus,
  FaultTimelineEvent,
  RunStateBroadcast,
  ServerToClientEvents,
  TelemetryPoint,
} from '@containerguard/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4100';
const MAX_LIVE_POINTS = 600;

export interface LiveTelemetryState {
  socketConnected: boolean;
  dockerStatus: DockerStatus | null;
  activeState: RunStateBroadcast | null;
  points: TelemetryPoint[];
  events: FaultTimelineEvent[];
}

export function useSocketTelemetry(): LiveTelemetryState {
  const queryClient = useQueryClient();
  const socketRef = useRef<Socket<ServerToClientEvents, ClientToServerEvents> | null>(null);
  const currentRunIdRef = useRef<string | null>(null);

  const [socketConnected, setSocketConnected] = useState(false);
  const [dockerStatus, setDockerStatus] = useState<DockerStatus | null>(null);
  const [activeState, setActiveState] = useState<RunStateBroadcast | null>(null);
  const [points, setPoints] = useState<TelemetryPoint[]>([]);
  const [events, setEvents] = useState<FaultTimelineEvent[]>([]);

  useEffect(() => {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(WS_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('telemetry:subscribe');
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('containers:status', (payload) => {
      setDockerStatus(payload);
    });

    socket.on('run:state', (payload) => {
      if (currentRunIdRef.current !== payload.runId && payload.status === 'RUNNING') {
        currentRunIdRef.current = payload.runId;
        setPoints([]);
        setEvents([]);
      }
      setActiveState(payload);
      if (payload.phase === 'COMPLETED') {
        void queryClient.invalidateQueries({ queryKey: ['runs'] });
        void queryClient.invalidateQueries({ queryKey: ['scenarios'] });
      }
    });

    socket.on('run:telemetry', ({ runId, point }) => {
      if (currentRunIdRef.current !== runId) {
        currentRunIdRef.current = runId;
        setPoints([point]);
        return;
      }
      setPoints((prev) => {
        const next = [...prev, point];
        return next.length > MAX_LIVE_POINTS
          ? next.slice(next.length - MAX_LIVE_POINTS)
          : next;
      });
    });

    socket.on('run:event', ({ runId, event }) => {
      if (currentRunIdRef.current !== runId) {
        currentRunIdRef.current = runId;
        setEvents([event]);
        return;
      }
      setEvents((prev) => [...prev, event]);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [queryClient]);

  return {
    socketConnected,
    dockerStatus,
    activeState,
    points,
    events,
  };
}

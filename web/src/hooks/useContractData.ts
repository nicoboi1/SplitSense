import { useQuery } from "@tanstack/react-query";
import {
  fetchParticipantRooms,
  fetchRoom,
  fetchRooms,
  fetchStats,
} from "../lib/contract";
import { CONTRACT_ADDRESS } from "../config";

const enabled = Boolean(CONTRACT_ADDRESS);

export function useRoom(id: number | undefined) {
  return useQuery({
    queryKey: ["room", id],
    queryFn: () => fetchRoom(id!),
    enabled: enabled && id !== undefined && Number.isFinite(id),
    refetchInterval: 15_000,
  });
}

export function useRooms(offset = 0, limit = 12) {
  return useQuery({
    queryKey: ["rooms", offset, limit],
    queryFn: () => fetchRooms(offset, limit),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useMyRooms(address?: string) {
  return useQuery({
    queryKey: ["myRooms", address?.toLowerCase()],
    queryFn: () => fetchParticipantRooms(address!),
    enabled: enabled && Boolean(address),
    refetchInterval: 30_000,
  });
}

export function useStats() {
  return useQuery({
    queryKey: ["stats"],
    queryFn: fetchStats,
    enabled,
    refetchInterval: 60_000,
    retry: 1,
  });
}

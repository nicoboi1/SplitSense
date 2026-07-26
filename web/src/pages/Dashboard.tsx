import { Link } from "react-router-dom";
import { useAccount } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useMyRooms } from "../hooks/useContractData";
import { RoomCard } from "../components/RoomCard";
import { EmptyState, ErrorState, Skeleton } from "../components/ui";
import { CONTRACT_ADDRESS, NETWORK_LABEL } from "../config";
import { readErrorMessage } from "./Explore";

export function Dashboard() {
  const { address, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { data, isPending, isError, error, refetch } = useMyRooms(address);

  if (!CONTRACT_ADDRESS) {
    return (
      <EmptyState
        title="Contract not deployed yet"
        hint={`Deploy to ${NETWORK_LABEL} and set VITE_CONTRACT_ADDRESS to enable the dashboard.`}
      />
    );
  }

  if (!isConnected) {
    return (
      <EmptyState
        title="Your seat at the table"
        hint="Connect a wallet to see the split rooms where you are the initiator or a participant."
        action={
          <button
            type="button"
            className="btn-primary"
            onClick={() => openConnectModal?.()}
          >
            Connect wallet
          </button>
        }
      />
    );
  }

  const initiated = data?.filter((r) => r.is_initiator) ?? [];
  const participating = data?.filter((r) => !r.is_initiator) ?? [];

  return (
    <div className="space-y-10">
      <header>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          My table
        </h1>
        <p className="mt-1 text-sm text-ink-subtle">
          Rooms where your address sits at the table.
        </p>
      </header>

      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-[130px]" />
          ))}
        </div>
      ) : isError || !data ? (
        <ErrorState
          message={readErrorMessage(error)}
          onRetry={() => refetch()}
        />
      ) : data.length === 0 ? (
        <EmptyState
          title="No rooms yet"
          hint="Create a split room, or ask an initiator to add your address before funding."
          action={
            <Link to="/create" className="btn-primary">
              Create split room
            </Link>
          }
        />
      ) : (
        <>
          {initiated.length > 0 && (
            <section className="space-y-3">
              <h2 className="eyebrow">Initiated by you</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {initiated.map((r) => (
                  <RoomCard key={r.id} room={r} />
                ))}
              </div>
            </section>
          )}
          {participating.length > 0 && (
            <section className="space-y-3">
              <h2 className="eyebrow">You are a participant</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {participating.map((r) => (
                  <RoomCard key={r.id} room={r} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

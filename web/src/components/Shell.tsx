import { type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { PieChart } from "lucide-react";
import {
  CHAIN_ID,
  CONTRACT_ADDRESS,
  NETWORK_LABEL,
  explorerAddress,
} from "../config";

function Wordmark() {
  return (
    <Link
      to="/"
      className="-ml-1 flex items-center gap-2 rounded-md px-1 py-1.5 font-display text-[17px] font-semibold tracking-tight text-ink transition-colors hover:text-lime"
    >
      <span className="grid h-7 w-7 place-items-center rounded-md bg-lime text-lime-ink">
        <PieChart className="h-4 w-4" aria-hidden />
      </span>
      SplitSense
    </Link>
  );
}

const navCls = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm transition-colors ${
    isActive
      ? "text-ink bg-surface-2"
      : "text-ink-subtle hover:text-ink hover:bg-surface-1"
  }`;

export function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="grain relative flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-shell items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-6">
            <Wordmark />
            <nav
              className="hidden items-center gap-1 sm:flex"
              aria-label="Main navigation"
            >
              <NavLink to="/rooms" className={navCls}>
                Rooms
              </NavLink>
              <NavLink to="/dashboard" className={navCls}>
                My table
              </NavLink>
            </nav>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              to="/create"
              className={`btn-primary hidden sm:inline-flex ${
                pathname === "/create" ? "opacity-80" : ""
              }`}
            >
              Create split room
            </Link>
            <ConnectButton
              chainStatus="icon"
              accountStatus="address"
              showBalance={false}
            />
          </div>
        </div>
        {/* mobile nav */}
        <nav
          className="flex items-center gap-1 border-t border-hairline px-3 py-1.5 sm:hidden"
          aria-label="Main navigation (mobile)"
        >
          <NavLink to="/rooms" className={navCls}>
            Rooms
          </NavLink>
          <NavLink to="/dashboard" className={navCls}>
            My table
          </NavLink>
          <NavLink to="/create" className={navCls}>
            Create
          </NavLink>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-shell flex-1 px-4 pb-20 pt-8">
        {children}
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-shell flex-col gap-2 px-4 py-6 text-[12.5px] text-ink-tertiary sm:flex-row sm:items-center sm:justify-between">
          {/* The app settles escrow and shows validator verdicts, so the
              network it runs on stays stated somewhere on every page — quietly,
              rather than as a banner. */}
          <p>
            SplitSense — a GenLayer contribution court. Multi-model validators
            draw the pie; the contract settles it.{" "}
            <span className="text-ink-subtle">
              Running on {NETWORK_LABEL} (chain {CHAIN_ID}); test GEN only.
            </span>
          </p>
          <p className="font-mono">
            {CONTRACT_ADDRESS ? (
              <a
                className="hover:text-ink transition-colors"
                href={explorerAddress(CONTRACT_ADDRESS)}
                target="_blank"
                rel="noreferrer"
              >
                contract {CONTRACT_ADDRESS.slice(0, 10)}…
              </a>
            ) : (
              "contract: not deployed yet"
            )}
          </p>
        </div>
      </footer>
    </div>
  );
}

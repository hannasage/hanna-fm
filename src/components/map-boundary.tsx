"use client";

import { Component, type ReactNode } from "react";

type Props = {
  /** Draws the fallback. `reset` clears the fault and draws the children again. */
  fallback: (reset: () => void, error: Error) => ReactNode;
  /** Told once when a child throws, so the page can pick another way to show the same thing. */
  onError?: (error: Error) => void;
  children: ReactNode;
};

type State = { error: Error | null };

/** Catches a fault in the part of the page below it, so the rest of the page keeps working. */
export class MapBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    this.props.onError?.(error);
  }

  reset = () => this.setState({ error: null });

  render() {
    return this.state.error ? this.props.fallback(this.reset, this.state.error) : this.props.children;
  }
}

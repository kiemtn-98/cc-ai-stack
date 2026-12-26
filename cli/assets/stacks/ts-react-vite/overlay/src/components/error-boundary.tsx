import { Component, type ReactNode } from 'react';
import { reportRenderError } from '../report-error';
import { ErrorFallback } from './error-fallback';

/** Keeps the frame of the app when a screen fails to render. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    reportRenderError(error);
  }

  render() {
    return this.state.failed ? <ErrorFallback onRetry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}

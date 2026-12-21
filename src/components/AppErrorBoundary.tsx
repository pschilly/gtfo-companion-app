import React from 'react';

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  public constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  public static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  public override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled UI error:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-stone-950 text-stone-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-red-500/40 bg-stone-900/95 p-6 shadow-2xl space-y-4">
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-stone-100">GTFO Companion Encountered an Error</h1>
            <p className="text-xs text-stone-400">
              A rendering error interrupted this view. Reloading the app usually restores normal operation.
            </p>
          </div>
          <div className="rounded-lg bg-stone-950 border border-stone-800 p-3 text-xs font-mono text-red-300 break-words">
            {this.state.message}
          </div>
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm transition-colors"
          >
            Reload Companion App
          </button>
        </div>
      </div>
    );
  }
}

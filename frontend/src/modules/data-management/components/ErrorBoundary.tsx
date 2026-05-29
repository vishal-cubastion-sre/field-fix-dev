import React from 'react';

interface Props {
  /** Short label shown alongside the error message. */
  label?: string;
  children: React.ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Tiny error boundary scoped to the Data Management Console. Catches render
 * errors inside any sub-tab so a single bad response can't blank the entire
 * page; the user can switch tabs or refresh to retry.
 */
export default class DataManagementErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error('[DataManagement] render error', error, info);
  }

  reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <div className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <div className="mb-2 font-semibold">
            {this.props.label ?? 'Something went wrong rendering this view.'}
          </div>
          <div className="mb-3 break-words font-mono text-xs">
            {this.state.error.message}
          </div>
          <button
            type="button"
            onClick={this.reset}
            className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

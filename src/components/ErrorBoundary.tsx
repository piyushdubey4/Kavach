import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Kavach ErrorBoundary caught error:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
            <div className="flex items-center gap-3 text-red-700 mb-4">
              <ShieldAlert className="w-7 h-7 shrink-0" />
              <h1 className="text-xl font-bold text-slate-900">Something interrupted Kavach</h1>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed mb-6">
              Please reload the view below. If you see a permission message, make sure you are signed in with a verified Google account.
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 mb-6 text-xs font-mono text-slate-600 break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Return to Kavach
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

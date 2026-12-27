import { Component } from 'react';
import Button from './Button';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isConfigError =
        this.state.error?.message?.includes('App is not configured');

      return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center bg-bg px-4 text-text font-sans">
          <div className="w-full max-w-md rounded-[10px] border border-border bg-surface p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[6px] border border-border bg-raised text-text mb-4">
              <i
                className={`text-2xl ${
                  isConfigError ? 'ri-settings-5-line' : 'ri-error-warning-line text-danger'
                }`}
              />
            </div>

            <h1 className="text-xl font-medium tracking-tight text-text">
              {isConfigError ? 'App is not configured' : 'Something went wrong'}
            </h1>

            <p className="mt-2 text-sm text-muted leading-relaxed">
              {isConfigError
                ? 'The production application is missing the VITE_API_BASE_URL environment variable. Please configure it in your hosting deployment settings.'
                : this.state.error?.message || 'An unexpected client error occurred while rendering the workspace.'}
            </p>

            <div className="mt-6 flex justify-center gap-3">
              <Button variant="primary" size="sm" onClick={this.handleReload}>
                Reload Application
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;

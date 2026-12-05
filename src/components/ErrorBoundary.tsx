import { Component, type ReactNode } from "react";
import { api } from "../api";
import { t } from "../i18n";

/** If drawing the app fails, show what went wrong and a way out instead of an empty window. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error(error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash">
        <b>{t("Something went wrong while drawing Collector.")}</b>
        <pre>{String(error.stack ?? error.message ?? error)}</pre>
        <div className="crash-actions">
          <button className="primary-btn" onClick={() => location.reload()}>
            {t("Try again")}
          </button>
          <button
            className="ghost-btn"
            onClick={() =>
              api
                .closeLibrary()
                .catch(() => {})
                .finally(() => location.reload())
            }
          >
            {t("Close catalog")}
          </button>
        </div>
      </div>
    );
  }
}

import { useEffect, useRef } from 'react';
import Modal from '../../../components/Modal';
import Button from '../../../components/Button';
import {
  ensureMonacoConfigured,
  VOLAITILE_THEME_NAME,
  monaco,
} from '../../../utils/monacoSetup';

ensureMonacoConfigured();

export const DiffPreviewModal = ({
  isOpen,
  onClose,
  onConfirmApply,
  fileName,
  language,
  originalCode = '',
  modifiedCode = '',
}) => {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !containerRef.current) return;

    const lang = language || 'plaintext';
    const originalModel = monaco.editor.createModel(originalCode, lang);
    const modifiedModel = monaco.editor.createModel(modifiedCode, lang);

    const diffEditor = monaco.editor.createDiffEditor(containerRef.current, {
      theme: VOLAITILE_THEME_NAME,
      readOnly: true,
      renderSideBySide: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      fontSize: 12,
      fontFamily: '"IBM Plex Mono", monospace',
      automaticLayout: true,
    });

    diffEditor.setModel({
      original: originalModel,
      modified: modifiedModel,
    });

    return () => {
      // Reset and dispose the DiffEditorWidget BEFORE disposing its TextModels
      try {
        diffEditor.setModel(null);
      } catch {
        // Ignore if already detached
      }
      diffEditor.dispose();
      if (!originalModel.isDisposed()) originalModel.dispose();
      if (!modifiedModel.isDisposed()) modifiedModel.dispose();
    };
  }, [isOpen, language, modifiedCode, originalCode]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Review Changes for ${fileName || 'File'}`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-text-secondary">
          <div className="flex items-center gap-2">
            <i className="ri-git-compare-line text-accent text-sm" />
            <span>
              Review the diff before replacing the full contents of{' '}
              <span className="font-mono text-white">{fileName}</span>.
            </span>
          </div>
          <span className="font-mono text-[10px] uppercase text-text-muted">
            {language || 'plaintext'}
          </span>
        </div>

        <div
          ref={containerRef}
          className="h-[360px] sm:h-[420px] w-full overflow-hidden rounded-xl border border-white/[0.12] bg-bg"
        />

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onConfirmApply?.(modifiedCode);
              onClose?.();
            }}
            icon={<i className="ri-check-line text-xs" />}
          >
            Apply Full Replacement
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default DiffPreviewModal;

import React, { useMemo, useEffect, useRef } from 'react';
import { Editor, PluginManager, Plugin, sanitizeInputHTML, getCleanEditorHTML, setStyleNonce, shareStylesWithRootOf } from '@editora/core';
import { StatusBar } from '@editora/core';
import { Toolbar } from './Toolbar';
import { EditorContent } from './EditorContent';
import { FloatingToolbar } from './FloatingToolbar';
import { DynamicProviderWrapper } from './DynamicProviderWrapper';
import { RichTextEditorProps, EditorAPI } from '../types';
import { isApprovalLocked, isViewOnlyCommand } from '../utils/lockedEditor';
import { mergeConfig } from '../utils/mergeConfig';
import { runPluginInitHooks } from '../utils/runPluginInitHooks';
import { useIsPastHydration } from '../hooks/useIsPastHydration';
import { getContentText, getCursorPosition, calculateTextStats, getSelectionInfo } from '@editora/core';

// Plugin Providers - These are now handled by DynamicProviderWrapper
// Each plugin can define its own provider through the context property
// Only essential providers are imported directly here

// Page-wide command registry: commands added with registerEditorCommand(), and the fallback when a command
// is run with no editor in context. A plugin's own commands are looked up on its editor first (below), since
// with two editors on a page the last one to register a name would otherwise run for both.
const commandRegistry = new Map<string, (params?: any, context?: any) => any>();

// Each editor root carries the plugins it was given, under a key shared by every copy of Editora on the page
// (the web component sets the same one). Plugins read it to find their own instance for an editor.
const EDITOR_PLUGINS = Symbol.for('editora.plugins');

const findEditorCommand = (root: HTMLElement | null, command: string) => {
  const plugins = (root as any)?.[EDITOR_PLUGINS] as Plugin[] | undefined;
  const owner = plugins?.find((plugin) => typeof plugin.commands?.[command] === 'function');
  return owner?.commands?.[command] as ((params?: any, context?: any) => any) | undefined;
};

const resolveCommandContext = () => {
  if (typeof window === 'undefined') {
    return { editorElement: null, contentElement: null };
  }

  let root = ((window as any).__editoraCommandEditorRoot as HTMLElement | null) || null;
  if (!root) {
    const trigger = ((window as any).__editoraLastCommandButton as HTMLElement | null) || null;
    root = (trigger?.closest('[data-editora-editor], .rte-editor, .editora-editor, editora-editor') as HTMLElement | null) || null;
  }

  const content =
    (root?.querySelector('.rte-content, .editora-content') as HTMLElement | null) ||
    (root?.matches('.rte-content, .editora-content') ? root : null);
  return {
    editorElement: root,
    contentElement: content,
  };
};

// Initialize global command functions
if (typeof window !== 'undefined') {
  (window as any).registerEditorCommand = (command: string, handler: (params?: any) => void) => {
    commandRegistry.set(command, handler);
  };

  (window as any).executeEditorCommand = (command: string, params?: any) => {
    const context = resolveCommandContext();
    // An approved text is locked until it is reopened, for commands as well as for typing.
    if (isApprovalLocked(context.contentElement) && !isViewOnlyCommand(command)) return false;
    const handler = findEditorCommand(context.editorElement, command) || commandRegistry.get(command);
    if (handler) {
      return (handler as any)(params, context);
    } else {
      console.warn(`No handler registered for command: ${command}`);
      return false;
    }
  };
}

const EditorCore: React.FC<RichTextEditorProps> = (props) => {
  // Before any style is added (and styles added earlier are added again with it). Browser only: a server render
  // must not leave one request's nonce for the next.
  if (props.nonce && typeof document !== 'undefined') setStyleNonce(props.nonce);
  const config = useMemo(() => mergeConfig(props), [
    props.id,
    props.className,
    props.value,
    props.defaultValue,
    props.readonly,
    props.placeholder,
    props.plugins,
    props.toolbar,
    props.menubar,
    props.contextMenu,
    props.media,
    props.paste,
    props.history,
    props.language,
    props.spellcheck,
    props.autosave,
    props.accessibility,
    props.performance,
    props.content,
    props.security,
    props.floatingToolbar,
    props.mediaConfig,
  ]);
  
  const editorRef = useRef<Editor | null>(null);
  const apiRef = useRef<EditorAPI | null>(null);
  const onInitRef = useRef(props.onInit);
  const onDestroyRef = useRef(props.onDestroy);
  const onChangeRef = useRef(props.onChange);
  const changeSubscribersRef = useRef(new Set<(html: string) => void>());
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const statusBarRef = useRef<StatusBar | null>(null);
  const statusBarElementRef = useRef<HTMLDivElement>(null);
  
  // Keep callback refs up to date
  useEffect(() => {
    onInitRef.current = props.onInit;
    onDestroyRef.current = props.onDestroy;
    onChangeRef.current = props.onChange;
  });

  const handleContentChange = (html: string) => {
    onChangeRef.current?.(html);
    changeSubscribersRef.current.forEach((subscriber) => {
      try {
        subscriber(html);
      } catch (error) {
        console.error('Editora onChange subscriber failed:', error);
      }
    });
  };

  // This runs while rendering, which also happens on the server and, for server-rendered HTML, while
  // React hydrates it. A plugin's init hook builds DOM and adds listeners (collaboration even takes hold of
  // the editor that is already in the page), so it must not run on the server or against HTML that React has
  // not hydrated yet: there the plugins are only listed, which is all the toolbar needs to render, and their
  // init hooks run in the effect below once hydration is over. A client-only render inits them right here.
  const pastHydration = useIsPastHydration();
  const listedOnlyRef = useRef<Plugin[]>([]);

  const editor = useMemo(() => {
    const pluginManager = new PluginManager();
    const listedOnly: Plugin[] = [];
    config.plugins.forEach(p => {
      if (pastHydration) {
        pluginManager.register(p);
      } else {
        pluginManager.plugins.push(p);
        listedOnly.push(p);
      }
      
      // Register commands from native plugins in global registry for backward compatibility
      if (p.commands && typeof window !== 'undefined') {
        Object.entries(p.commands).forEach(([commandName, commandFn]) => {
          commandRegistry.set(commandName, commandFn);
        });
      }
    });
    listedOnlyRef.current = listedOnly;
    const editorInstance = new Editor(pluginManager);
    editorRef.current = editorInstance;
    return editorInstance;
    // pastHydration is not a dependency: the editor must stay the same instance when hydration ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.plugins]);

  // Tell the page which plugins belong to this editor (see EDITOR_PLUGINS).
  useEffect(() => {
    const root = editorContainerRef.current as any;
    if (!root) return;
    root[EDITOR_PLUGINS] = config.plugins;
    return () => {
      if (root[EDITOR_PLUGINS] === config.plugins) delete root[EDITOR_PLUGINS];
    };
  }, [config.plugins]);

  // Styles added to the page's head do not reach an editor inside a shadow root: copy them in.
  useEffect(() => shareStylesWithRootOf(editorContainerRef.current), []);

  // Declared before the effects below so the init hooks still run before onInit.
  useEffect(() => {
    if (!pastHydration) return;
    const pending = listedOnlyRef.current;
    if (pending.length === 0) return;
    listedOnlyRef.current = [];
    pending.forEach(runPluginInitHooks);
  }, [pastHydration, editor]);

  // Build EditorAPI - only run once on mount
  useEffect(() => {
    const api: EditorAPI = {
      getHTML: () => {
        const contentEl = editorContainerRef.current?.querySelector('.rte-content') as HTMLElement;
        return getCleanEditorHTML(contentEl);
      },
      setHTML: (html: string) => {
        const contentEl = editorContainerRef.current?.querySelector('.rte-content') as HTMLElement;
        if (contentEl) {
          contentEl.innerHTML = sanitizeInputHTML(html, config.content, config.security);
        }
      },
      execCommand: (name: string, value?: any) => {
        if (typeof window !== 'undefined' && (window as any).executeEditorCommand) {
          (window as any).__editoraCommandEditorRoot = editorContainerRef.current || null;
          (window as any).executeEditorCommand(name, value);
        }
      },
      registerCommand: (name: string, fn: (params?: any) => void) => {
        if (typeof window !== 'undefined' && (window as any).registerEditorCommand) {
          (window as any).registerEditorCommand(name, fn);
        }
      },
      focus: () => {
        const contentEl = editorContainerRef.current?.querySelector('.rte-content') as HTMLElement;
        contentEl?.focus();
      },
      blur: () => {
        const contentEl = editorContainerRef.current?.querySelector('.rte-content') as HTMLElement;
        contentEl?.blur();
      },
      destroy: () => {
        // Cleanup logic
        if (onDestroyRef.current) {
          onDestroyRef.current();
        }
      },
      onChange: (fn: (html: string) => void) => {
        changeSubscribersRef.current.add(fn);
        return () => {
          changeSubscribersRef.current.delete(fn);
        };
      },
      getState: () => ({
        plugins: config.plugins,
        config,
      }),
      toolbar: { 
        items: (editor as any).toolbar?.items || [],
      },
    };
    
    apiRef.current = api;
    
    // Call onInit if provided
    if (onInitRef.current) {
      onInitRef.current(api);
    }
    
    return () => {
      changeSubscribersRef.current.clear();
      if (onDestroyRef.current) {
        onDestroyRef.current();
      }
    };
  }, []); // Empty deps - only run once on mount

  // Status bar setup, updates, and event handling
  useEffect(() => {
    if (config.statusbar.enabled && statusBarElementRef.current && editorContainerRef.current) {
      // Create status bar if it doesn't exist
      if (!statusBarRef.current) {
        statusBarRef.current = new StatusBar({
          enabled: true,
          position: config.statusbar.position
        });
        statusBarRef.current.create(statusBarElementRef.current);
      }

      // Set up status bar updates
      const contentEl = editorContainerRef.current.querySelector('.rte-content') as HTMLElement;
      if (contentEl) {
        const hasFocusWithinEditor = () => {
          const activeElement = document.activeElement;
          return !!activeElement && (activeElement === contentEl || contentEl.contains(activeElement));
        };

        const isEditorInViewport = () => {
          const rect = contentEl.getBoundingClientRect();
          return rect.bottom >= 0 && rect.top <= window.innerHeight;
        };

        const getSelectionRangeInEditor = (): Range | null => {
          const selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return null;

          const range = selection.getRangeAt(0);
          const commonAncestor = range.commonAncestorContainer;
          return contentEl.contains(commonAncestor) ? range : null;
        };

        const updateStatusBar = (fromSelectionEvent = false) => {
          const viewportOnlyScan = config.performance.viewportOnlyScan !== false;
          if (viewportOnlyScan && !isEditorInViewport() && !hasFocusWithinEditor()) {
            return;
          }

          const rangeInEditor = getSelectionRangeInEditor();
          const isRelevantSelectionChange = !!rangeInEditor || hasFocusWithinEditor();

          // Ignore selection changes that belong to other editors/DOM areas.
          if (fromSelectionEvent && !isRelevantSelectionChange) {
            return;
          }

          const textLines = getContentText(contentEl).split('\n');
          const { words } = calculateTextStats(textLines.join('\n'));
          const chars = textLines.reduce((total, line) => total + line.length, 0);
          const lines = textLines.length;

          let cursorPosition, selectionInfo;

          if (rangeInEditor) {
            cursorPosition = getCursorPosition(contentEl, rangeInEditor);

            // A selection with no text in it (from the end of one paragraph to the start of the next) reads as a caret.
            if (rangeInEditor.toString()) {
              const end = rangeInEditor.cloneRange();
              end.collapse(false);
              selectionInfo = getSelectionInfo(rangeInEditor, cursorPosition, getCursorPosition(contentEl, end));
              cursorPosition = undefined; // Don't show cursor position when text is selected
            }
          }

          statusBarRef.current?.update({
            wordCount: words,
            charCount: chars,
            lineCount: lines,
            cursorPosition,
            selectionInfo
          });
        };

        const handleInput = () => updateStatusBar();
        const handleSelectionChange = () => updateStatusBar(true);
        const handleFocus = () => updateStatusBar();
        const handleBlur = () => updateStatusBar();

        // Add event listeners for real-time updates
        contentEl.addEventListener('input', handleInput);
        contentEl.addEventListener('focus', handleFocus);
        contentEl.addEventListener('blur', handleBlur);
        document.addEventListener('selectionchange', handleSelectionChange);

        // Initial update
        updateStatusBar();

        // Store cleanup function
        return () => {
          contentEl.removeEventListener('input', handleInput);
          contentEl.removeEventListener('focus', handleFocus);
          contentEl.removeEventListener('blur', handleBlur);
          document.removeEventListener('selectionchange', handleSelectionChange);
        };
      }
    } else {
      // Destroy status bar if disabled
      if (statusBarRef.current) {
        statusBarRef.current.destroy();
        statusBarRef.current = null;
      }
    }

    return () => {
      if (statusBarRef.current) {
        statusBarRef.current.destroy();
        statusBarRef.current = null;
      }
    };
  }, [config.statusbar.enabled, config.statusbar.position, config.performance.viewportOnlyScan]);

  const floatingToolbarEnabled = config.toolbar.floating ?? false;
  const toolbarPosition = (config.toolbar as any).position || 'top';
  const stickyToolbar = config.toolbar.sticky ?? false;
  const showMoreOptions = config.toolbar.showMoreOptions ?? true;

  return (
    <DynamicProviderWrapper plugins={config.plugins}>
      <div
        ref={editorContainerRef}
        id={config.id}
        data-editora-editor
        data-readonly={config.readonly ? 'true' : 'false'}
        className={`rte-editor ${config.className || ""}`}
        lang={config.language.locale}
        dir={config.language.direction}
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%'
        }}
      >
        {toolbarPosition !== 'bottom' && (
          <Toolbar 
            editor={editor}
            position={toolbarPosition}
            sticky={stickyToolbar}
            floating={floatingToolbarEnabled}
            readonly={config.readonly}
            showMoreOptions={showMoreOptions}
            itemsOverride={config.toolbar.items}
          />
        )}
        <EditorContent 
          editor={editor}
          defaultValue={config.defaultValue}
          value={config.value}
          readonly={config.readonly}
          autofocus={props.autofocus}
          placeholder={config.placeholder}
          ariaLabel={props.ariaLabel}
          ariaLabelledBy={props.ariaLabelledBy}
          ariaDescribedBy={props.ariaDescribedBy}
          ariaInvalid={props.ariaInvalid}
          onChange={handleContentChange}
          pasteConfig={config.paste}
          contentConfig={config.content}
          securityConfig={config.security}
          performanceConfig={config.performance}
          accessibilityConfig={config.accessibility}
          autosaveConfig={config.autosave}
          contextMenuConfig={config.contextMenu}
          spellcheckConfig={config.spellcheck}
          roundBottomCorners={toolbarPosition !== 'bottom' && !config.statusbar.enabled}
        />
        {toolbarPosition === 'bottom' && (
          <Toolbar 
            editor={editor}
            position={toolbarPosition}
            sticky={stickyToolbar}
            floating={floatingToolbarEnabled}
            readonly={config.readonly}
            showMoreOptions={showMoreOptions}
            itemsOverride={config.toolbar.items}
          />
        )}
        <FloatingToolbar
          editor={editor}
          isEnabled={floatingToolbarEnabled}
          viewportOnlyScan={config.performance.viewportOnlyScan}
          readonly={config.readonly}
        />
        {config.statusbar.enabled && (
          <div 
            ref={statusBarElementRef}
            className="editora-statusbar-container"
            style={{ order: config.statusbar.position === 'top' ? -1 : 1 }}
          />
        )}
      </div>
    </DynamicProviderWrapper>
  );
};

export const RichTextEditor: React.FC<RichTextEditorProps> = (props) => {
  return <EditorCore {...props} />;
};

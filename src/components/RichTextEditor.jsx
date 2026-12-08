import React, { useState, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Code2,
  Minus,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Link2,
  Unlink,
  RemoveFormatting,
  Undo2,
  Redo2,
  Check,
  X
} from 'lucide-react';

function ToolbarButton({ active, disabled, onClick, title, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`p-1.5 rounded-[3px] border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
        active
          ? 'bg-[#DCEFF9] text-[#006A91] border-[#8EC1DA] shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]'
          : 'border-transparent text-[#555555] hover:bg-white hover:border-[#CCCCCC] hover:text-[#222222]'
      }`}
    >
      {children}
    </button>
  );
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder = 'Escribe los detalles de este acontecimiento...',
  variant = 'default',
  mode = 'compact',
  stickyToolbar = false,
  onEditorReady
}) {
  const isFutureVariant = variant === 'future';
  const isDocumentMode = mode === 'document';
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: isDocumentMode ? [1, 2, 3] : [2, 3] },
        link: {
          openOnClick: false,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
            target: '_blank'
          }
        }
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph']
      }),
      Placeholder.configure({
        placeholder
      })
    ],
    content: value || '<p></p>',
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    }
  });

  useEffect(() => {
    if (editor && typeof onEditorReady === 'function') {
      onEditorReady(editor);
    }
  }, [editor, onEditorReady]);

  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if (value !== undefined && value !== current) {
      editor.commands.setContent(value || '<p></p>', false);
    }
  }, [value, editor]);

  if (!editor) {
    return (
      <div className="rounded-[4px] border border-[#CCCCCC] bg-[#F8FAFB] p-4 text-xs text-[#777777]">
        Cargando editor...
      </div>
    );
  }

  const openLinkEditor = () => {
    const previousUrl = editor.getAttributes('link').href || '';
    setLinkUrl(previousUrl);
    setShowLinkInput((prev) => !prev);
  };

  const applyLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    }
    setShowLinkInput(false);
    setLinkUrl('');
  };

  return (
    <div
      className={`rounded-[4px] ${
        isDocumentMode ? 'overflow-x-clip' : 'overflow-hidden'
      } shadow-[inset_0_1px_2px_rgba(0,0,0,0.08)] focus-within:border-[#4EB1E8] focus-within:shadow-[0_0_6px_rgba(82,168,236,0.6)] transition-all ${
        isFutureVariant
          ? 'border border-dashed border-[#74B1D3] bg-[#F8FCFE]'
          : 'border border-[#B9C8D1] border-t-[#A2B3BE] bg-white'
      }`}
    >
      <div
        className={`flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b shadow-[inset_0_1px_0_#FFFFFF] ${
          isDocumentMode ? 'rounded-t-[3px]' : ''
        } ${stickyToolbar ? 'sticky top-[44px] z-20' : ''} ${
          isFutureVariant
            ? 'bg-gradient-to-b from-[#F2F9FD] via-[#E6F3FA] to-[#D8EBF6] border-[#B4D4E6]'
            : 'bg-gradient-to-b from-[#FFFFFF] via-[#F3F3F3] to-[#E2E2E2] border-[#C5C5C5]'
        }`}
      >
        <ToolbarButton
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Negrita"
        >
          <Bold size={15} />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Cursiva"
        >
          <Italic size={15} />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Subrayado"
        >
          <UnderlineIcon size={15} />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Tachado"
        >
          <Strikethrough size={15} />
        </ToolbarButton>
        {isDocumentMode && (
          <ToolbarButton
            active={editor.isActive('code')}
            onClick={() => editor.chain().focus().toggleCode().run()}
            title="Código en línea"
          >
            <Code size={15} />
          </ToolbarButton>
        )}

        <div className="w-px h-4 bg-[#CCCCCC] mx-1.5" />

        {isDocumentMode && (
          <ToolbarButton
            active={editor.isActive('heading', { level: 1 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            title="Título principal"
          >
            <Heading1 size={15} />
          </ToolbarButton>
        )}
        <ToolbarButton
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          title="Título"
        >
          <Heading2 size={15} />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('heading', { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          title="Subtítulo"
        >
          <Heading3 size={15} />
        </ToolbarButton>

        <div className="w-px h-4 bg-[#CCCCCC] mx-1.5" />

        <ToolbarButton
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Lista con viñetas"
        >
          <List size={15} />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Lista numerada"
        >
          <ListOrdered size={15} />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          title="Cita"
        >
          <Quote size={15} />
        </ToolbarButton>
        {isDocumentMode && (
          <>
            <ToolbarButton
              active={editor.isActive('codeBlock')}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              title="Bloque de código"
            >
              <Code2 size={15} />
            </ToolbarButton>
            <ToolbarButton
              active={false}
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
              title="Línea divisoria"
            >
              <Minus size={15} />
            </ToolbarButton>
          </>
        )}

        <div className="w-px h-4 bg-[#CCCCCC] mx-1.5" />

        <ToolbarButton
          active={editor.isActive({ textAlign: 'left' })}
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          title="Alinear a la izquierda"
        >
          <AlignLeft size={15} />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive({ textAlign: 'center' })}
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          title="Centrar"
        >
          <AlignCenter size={15} />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive({ textAlign: 'right' })}
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          title="Alinear a la derecha"
        >
          <AlignRight size={15} />
        </ToolbarButton>
        {isDocumentMode && (
          <ToolbarButton
            active={editor.isActive({ textAlign: 'justify' })}
            onClick={() => editor.chain().focus().setTextAlign('justify').run()}
            title="Justificar"
          >
            <AlignJustify size={15} />
          </ToolbarButton>
        )}

        <div className="w-px h-4 bg-[#CCCCCC] mx-1.5" />

        <ToolbarButton
          active={editor.isActive('link') || showLinkInput}
          onClick={openLinkEditor}
          title="Insertar o editar enlace"
        >
          <Link2 size={15} />
        </ToolbarButton>
        {editor.isActive('link') && (
          <ToolbarButton
            active={false}
            onClick={() => editor.chain().focus().unsetLink().run()}
            title="Quitar enlace"
          >
            <Unlink size={15} />
          </ToolbarButton>
        )}
        {isDocumentMode && (
          <ToolbarButton
            active={false}
            onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}
            title="Limpiar formato"
          >
            <RemoveFormatting size={15} />
          </ToolbarButton>
        )}

        <div className="flex-1" />

        <ToolbarButton
          disabled={!editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
          title="Deshacer"
        >
          <Undo2 size={15} />
        </ToolbarButton>
        <ToolbarButton
          disabled={!editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
          title="Rehacer"
        >
          <Redo2 size={15} />
        </ToolbarButton>
      </div>

      {showLinkInput && (
        <div className="flex items-center gap-2 px-3 py-2 bg-[#EDF6FA] border-b border-[#C6D9E3]">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              } else if (e.key === 'Escape') {
                setShowLinkInput(false);
              }
            }}
            placeholder="https://ejemplo.com"
            className="tw-input flex-1 text-xs px-2.5 py-1.5"
            autoFocus
          />
          <button
            type="button"
            onClick={applyLink}
            className="tw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer"
          >
            <Check size={13} />
            Aplicar
          </button>
          <button
            type="button"
            onClick={() => setShowLinkInput(false)}
            className="tw-btn-secondary p-1 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <div
        onClick={(e) => {
          if (isDocumentMode && e.target === e.currentTarget) {
            editor.chain().focus('end').run();
          }
        }}
        className={
          isDocumentMode
            ? 'tw-thought-editor rounded-b-[3px] px-5 sm:px-8 py-6 sm:py-8 min-h-[500px] sm:min-h-[620px] cursor-text'
            : `p-3.5 max-h-72 overflow-y-auto ${isFutureVariant ? 'tw-future-prose' : ''}`
        }
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

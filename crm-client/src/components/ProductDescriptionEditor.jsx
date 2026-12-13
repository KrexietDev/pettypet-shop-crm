import { useEffect, useRef, useState } from 'react'
import { Bold, Eraser, Heading2, Heading3, Italic, List, ListOrdered, Pilcrow, Quote, Sparkles } from 'lucide-react'

const toolbar = [
  { command: 'formatBlock', value: 'h2', icon: Heading2, label: 'H2' },
  { command: 'formatBlock', value: 'h3', icon: Heading3, label: 'H3' },
  { command: 'formatBlock', value: 'p', icon: Pilcrow, label: 'Текст' },
  { command: 'bold', icon: Bold, label: 'Жирний' },
  { command: 'italic', icon: Italic, label: 'Курсив' },
  { command: 'insertUnorderedList', icon: List, label: 'Список' },
  { command: 'insertOrderedList', icon: ListOrdered, label: 'Нумерація' },
  { command: 'formatBlock', value: 'blockquote', icon: Quote, label: 'Цитата' },
]

export default function ProductDescriptionEditor({ value, onChange }) {
  const editorRef = useRef(null)
  const [mode, setMode] = useState('edit')

  useEffect(() => {
    const node = editorRef.current
    if (!node || document.activeElement === node) return
    if (node.innerHTML !== (value || '')) node.innerHTML = value || ''
  }, [value, mode])

  const emitChange = () => {
    onChange?.(sanitizeEditorHtml(editorRef.current?.innerHTML || ''))
  }

  const runCommand = (item) => {
    editorRef.current?.focus()
    document.execCommand(item.command, false, item.value || null)
    emitChange()
  }

  const addCallout = () => {
    editorRef.current?.focus()
    document.execCommand('insertHTML', false, '<p class="desc-callout"><strong>Важливо:</strong> </p>')
    emitChange()
  }

  const clearFormatting = () => {
    editorRef.current?.focus()
    document.execCommand('removeFormat', false, null)
    document.execCommand('formatBlock', false, 'p')
    emitChange()
  }

  const insertExample = () => {
    const html = [
      '<h2>White Delight pH-Balance Conditioner</h2>',
      '<p><strong>Ніжний професійний кондиціонер</strong> для щоденного догляду за шерстю собак і котів.</p>',
      '<h3>Переваги</h3>',
      '<ul>',
      '<li>Підходить собакам, котам і цуценятам від 4 місяців.</li>',
      '<li>Формула враховує природний pH шкіри тварин.</li>',
      '<li>Не сушить, не подразнює та допомагає розчісуванню.</li>',
      '</ul>',
      '<h3>Спосіб застосування</h3>',
      '<p>Нанести на чисту вологу шерсть, попередньо розвести з водою 1:2 - 1:10, залишити на 2-3 хвилини та ретельно змити.</p>',
      '<p class="desc-callout"><strong>Застереження:</strong> уникати потрапляння в очі та вуха тварини.</p>',
    ].join('')
    onChange?.(html)
    if (editorRef.current) editorRef.current.innerHTML = html
  }

  return (
    <div className="rich-editor">
      <div className="rich-editor-head">
        <div>
          <span className="label">Красивий опис для сайту</span>
          <p className="muted">Заголовки, списки, виділення і важливі блоки збережуться в картці товару.</p>
        </div>
        <div className="rich-editor-tabs">
          <button type="button" className={mode === 'edit' ? 'active' : ''} onClick={() => setMode('edit')}>Редактор</button>
          <button type="button" className={mode === 'html' ? 'active' : ''} onClick={() => setMode('html')}>HTML</button>
        </div>
      </div>

      {mode === 'edit' ? (
        <>
          <div className="rich-toolbar">
            {toolbar.map((item) => {
              const Icon = item.icon
              return (
                <button key={`${item.command}-${item.value || ''}`} type="button" onClick={() => runCommand(item)} title={item.label}>
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              )
            })}
            <button type="button" onClick={addCallout} title="Важливий блок"><Sparkles size={16} /><span>Важливо</span></button>
            <button type="button" onClick={clearFormatting} title="Очистити формат"><Eraser size={16} /><span>Очистити</span></button>
          </div>
          <div
            ref={editorRef}
            className="rich-editor-area"
            contentEditable
            suppressContentEditableWarning
            onInput={emitChange}
            onBlur={emitChange}
            data-placeholder="Напишіть опис: заголовок, короткий вступ, переваги списком, спосіб застосування, склад і застереження."
          />
          <button type="button" className="btn-secondary rich-template-btn" onClick={insertExample}>Вставити структуру як у прикладі</button>
        </>
      ) : (
        <textarea
          value={value || ''}
          onChange={(event) => onChange?.(sanitizeEditorHtml(event.target.value))}
          className="input-field textarea-field rich-html-field"
          placeholder="<h2>Заголовок</h2><p>Опис...</p>"
        />
      )}
    </div>
  )
}

function sanitizeEditorHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .trim()
}

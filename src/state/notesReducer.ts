import { mergeBlocks } from '../lib/notes/merge'
import { MAX_FOLDERS, MAX_NOTES, cleanFolderName, isBlank, normalizeBlocks, normalizeLine, reuseBlocks } from '../lib/notes/model'
import type { AppState, Note, NoteFolder, NoteLine } from '../types'
import type { Action } from './actions'

type NoteAction = Extract<Action, { type: `note/${string}` }>
type FolderAction = Extract<Action, { type: `folder/${string}` }>

/** Aplica `update` a una nota; si devuelve la misma referencia, el estado no cambia. */
function updateNote(state: AppState, id: string, update: (note: Note) => Note): AppState {
  const current = state.notes.find((note) => note.id === id)
  if (!current) return state
  const next = update(current)
  return next === current ? state : { ...state, notes: state.notes.map((note) => (note === current ? next : note)) }
}

const hasFolder = (state: AppState, id: string | null | undefined): id is string =>
  typeof id === 'string' && state.noteFolders.some((folder) => folder.id === id)

export function notesReducer(state: AppState, action: NoteAction): AppState {
  switch (action.type) {
    case 'note/add': {
      const blocks = normalizeBlocks(action.blocks)
      if (isBlank(blocks) || state.notes.length >= MAX_NOTES || state.notes.some((note) => note.id === action.id)) return state
      const note: Note = {
        id: action.id,
        blocks,
        folderId: hasFolder(state, action.folderId) ? action.folderId : null,
        pinned: false,
        taskId: action.taskId ?? null,
        createdAt: action.now,
        updatedAt: action.now,
        deletedAt: null,
      }
      return { ...state, notes: [...state.notes, note] }
    }

    case 'note/edit':
      return updateNote(state, action.id, (note) => {
        const { base, writer } = action
        const lines = action.blocks.map(normalizeLine).filter((line): line is NoteLine => line !== null)
        // Lo que ha llegado de otro dispositivo y el editor aún no enseña no se pierde al guardar.
        const merged = base && base !== note.blocks ? mergeBlocks(base, lines, note.blocks, writer) : lines
        const blocks = reuseBlocks(note.blocks, merged, writer)
        // Escribir en una eliminada la trae de vuelta: es que se quiere.
        if (blocks === note.blocks || !blocks.length) return note
        return { ...note, blocks, updatedAt: action.now, deletedAt: null }
      })

    case 'note/pin':
      return updateNote(state, action.id, (note) => (note.pinned === action.pinned ? note : { ...note, pinned: action.pinned }))

    case 'note/move': {
      const folderId = hasFolder(state, action.folderId) ? action.folderId : null
      return updateNote(state, action.id, (note) => (note.folderId === folderId ? note : { ...note, folderId }))
    }

    case 'note/link':
      return updateNote(state, action.id, (note) => (note.taskId === action.taskId ? note : { ...note, taskId: action.taskId }))

    case 'note/delete':
      return updateNote(state, action.id, (note) => (note.deletedAt === null ? { ...note, deletedAt: action.now } : note))

    case 'note/recover':
      return updateNote(state, action.id, (note) => (note.deletedAt === null ? note : { ...note, deletedAt: null }))

    case 'note/purge': {
      const gone = new Set(action.ids)
      return state.notes.some((note) => gone.has(note.id)) ? { ...state, notes: state.notes.filter((note) => !gone.has(note.id)) } : state
    }

    case 'note/restore':
      return state.notes.some((note) => note.id === action.note.id) ? state : { ...state, notes: [...state.notes, action.note] }
  }
}

export function foldersReducer(state: AppState, action: FolderAction): AppState {
  switch (action.type) {
    case 'folder/add': {
      const name = cleanFolderName(action.name)
      if (!name || state.noteFolders.length >= MAX_FOLDERS || hasFolder(state, action.id)) return state
      const folder: NoteFolder = { id: action.id, name, order: state.noteFolders.reduce((max, item) => Math.max(max, item.order + 1), 0) }
      return { ...state, noteFolders: [...state.noteFolders, folder] }
    }

    case 'folder/rename': {
      const name = cleanFolderName(action.name)
      const current = state.noteFolders.find((folder) => folder.id === action.id)
      if (!name || !current || current.name === name) return state
      return { ...state, noteFolders: state.noteFolders.map((folder) => (folder === current ? { ...folder, name } : folder)) }
    }

    case 'folder/remove':
      if (!hasFolder(state, action.id)) return state
      return {
        ...state,
        noteFolders: state.noteFolders.filter((folder) => folder.id !== action.id),
        notes: state.notes.map((note) => (note.folderId === action.id ? { ...note, folderId: null } : note)),
      }

    case 'folder/restore': {
      if (hasFolder(state, action.folder.id)) return state
      const back = new Set(action.noteIds)
      return {
        ...state,
        noteFolders: [...state.noteFolders, action.folder],
        // Si entre medias se movió a otra, se queda donde la pusieron.
        notes: state.notes.map((note) => (back.has(note.id) && note.folderId === null ? { ...note, folderId: action.folder.id } : note)),
      }
    }
  }
}

import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import type { Task } from '../components/TaskBoard'

const DB_STORAGE_KEY = 'openclaw-office:sqlite'
const TASKS_FALLBACK_KEY = 'openclaw-office:tasks-json'

let SQL: SqlJsStatic | null = null
let db: Database | null = null
let useFallbackStorage = false

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function readFallbackTasks(): Task[] {
  try {
    const raw = localStorage.getItem(TASKS_FALLBACK_KEY)
    return raw ? (JSON.parse(raw) as Task[]) : []
  } catch {
    return []
  }
}

function writeFallbackTasks(tasks: Task[]) {
  localStorage.setItem(TASKS_FALLBACK_KEY, JSON.stringify(tasks))
}

async function getSQL() {
  if (!SQL) {
    SQL = await initSqlJs({
      locateFile: (file) => `https://sql.js.org/dist/${file}`
    })
  }
  return SQL
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('sql.js init timeout')), ms)
    promise
      .then((value) => {
        window.clearTimeout(timer)
        resolve(value)
      })
      .catch((error) => {
        window.clearTimeout(timer)
        reject(error)
      })
  })
}

function ensureColumn(name: string, ddl: string) {
  if (!db) return
  const columns = db.exec('PRAGMA table_info(tasks)')
  const exists = columns[0]?.values.some((row) => row[1] === name)
  if (!exists) db.run(`ALTER TABLE tasks ADD COLUMN ${ddl}`)
}

export async function initDatabase() {
  if (db || useFallbackStorage) return db

  try {
    const sql = await withTimeout(getSQL(), 4000)
    const saved = localStorage.getItem(DB_STORAGE_KEY)
    db = saved ? new sql.Database(base64ToUint8(saved)) : new sql.Database()

    db.run(`
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        status TEXT NOT NULL,
        assignee TEXT DEFAULT '',
        resultStatus TEXT DEFAULT 'none',
        createdAt INTEGER NOT NULL,
        taskJson TEXT DEFAULT ''
      )
    `)

    ensureColumn('taskJson', "taskJson TEXT DEFAULT ''")
    persistDatabase()
    return db
  } catch {
    useFallbackStorage = true
    return null
  }
}

export function persistDatabase() {
  if (!db || useFallbackStorage) return
  const data = db.export()
  localStorage.setItem(DB_STORAGE_KEY, uint8ToBase64(data))
}

function parseTaskJson(raw: unknown): Partial<Task> | null {
  if (!raw) return null
  try {
    return JSON.parse(String(raw)) as Partial<Task>
  } catch {
    return null
  }
}

export async function getTasksFromDb(): Promise<Task[]> {
  await initDatabase()

  if (useFallbackStorage || !db) {
    return readFallbackTasks()
  }

  const result = db.exec(
    'SELECT id, title, description, status, assignee, resultStatus, createdAt, taskJson FROM tasks ORDER BY createdAt DESC'
  )

  if (!result.length) return []

  const [table] = result
  return table.values.map((row) => {
    const fromJson = parseTaskJson(row[7])
    return {
      ...(fromJson ?? {}),
      id: String(row[0]),
      title: String(fromJson?.title ?? row[1]),
      description: String(fromJson?.description ?? row[2] ?? ''),
      status: (fromJson?.status ?? row[3]) as Task['status'],
      assignee: fromJson?.assignee ?? (row[4] ? String(row[4]) : undefined),
      resultStatus: fromJson?.resultStatus ?? (row[5] ? (String(row[5]) as Task['resultStatus']) : 'none'),
      createdAt: Number(fromJson?.createdAt ?? fromJson?.created_at ?? row[6])
    } as Task
  })
}

export async function saveTasksToDb(tasks: Task[]) {
  await initDatabase()

  if (useFallbackStorage || !db) {
    writeFallbackTasks(tasks)
    return
  }

  db.run('DELETE FROM tasks')

  const insert = db.prepare(
    'INSERT INTO tasks (id, title, description, status, assignee, resultStatus, createdAt, taskJson) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )

  tasks.forEach((task) => {
    const createdAt = task.created_at ?? task.createdAt ?? Date.now()
    insert.run([
      task.id,
      task.title,
      task.description ?? '',
      task.status,
      task.assignee ?? task.owner ?? '',
      task.resultStatus ?? 'none',
      createdAt,
      JSON.stringify({ ...task, createdAt })
    ])
  })

  insert.free()
  persistDatabase()
}

export function isUsingFallbackStorage() {
  return useFallbackStorage
}

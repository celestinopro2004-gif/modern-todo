import { useState, useEffect } from "react"
import { supabase } from "./lib/supabaseClient"

function App() {
  const [session, setSession] = useState(null)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [tasks, setTasks] = useState([])
  const [newTask, setNewTask] = useState("")
  const [newDescription, setNewDescription] = useState("")
  const [newDueDate, setNewDueDate] = useState("")
  const [newCategory, setNewCategory] = useState("")
  const [categories, setCategories] = useState([])
  const [editingTask, setEditingTask] = useState(null)
  const [editTitle, setEditTitle] = useState("")
  const [loading, setLoading] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [filter, setFilter] = useState("all") // all, pending, completed
  const [selectedCategory, setSelectedCategory] = useState("all")

  // Obtener tareas
  const fetchTasks = async () => {
    if (!session?.user?.id) return
    
    setLoading(true)
    
    // Obtener tareas con sus categorías
    const { data, error } = await supabase
      .from("task")
      .select(`
        *,
        task_categories(
          categories(*)
        )
      `)
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: false })

    if (!error) {
      // Transformar datos para fácil acceso
      const tasksWithCategories = data.map(task => ({
        ...task,
        categories: task.task_categories?.map(tc => tc.categories) || []
      }))
      setTasks(tasksWithCategories)
    }
    setLoading(false)
  }

  // Obtener categorías
  const fetchCategories = async () => {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .eq("user_id", session.user.id)
      .order("name")

    if (!error) {
      setCategories(data)
    }
  }

  // Agregar categoría
  const addCategory = async () => {
    if (!newCategory.trim()) return

    const { error } = await supabase
      .from("categories")
      .insert([
        {
          name: newCategory,
          user_id: session.user.id,
          color: '#' + Math.floor(Math.random()*16777215).toString(16) // Color aleatorio
        }
      ])

    if (!error) {
      setNewCategory("")
      fetchCategories()
    }
  }

  // Agregar tarea
  const addTask = async () => {
    if (!newTask.trim() || !session?.user?.id) return

    const { data, error } = await supabase
      .from("task")
      .insert([
        {
          title: newTask,
          description: newDescription || null,
          due_date: newDueDate || null,
          user_id: session.user.id,
          completed: false
        }
      ])
      .select()

    if (!error && data[0]) {
      setNewTask("")
      setNewDescription("")
      setNewDueDate("")
      setShowAddForm(false)
      fetchTasks()
    }
  }

  // Eliminar tarea
  const deleteTask = async (id) => {
    if (confirm("¿Estás seguro de eliminar esta tarea?")) {
      const { error } = await supabase
        .from("task")
        .delete()
        .eq("id", id)

      if (!error) {
        fetchTasks()
      }
    }
  }

  // Marcar como completada/no completada
  const toggleTask = async (id, currentStatus) => {
    const { error } = await supabase
      .from("task")
      .update({ completed: !currentStatus })
      .eq("id", id)

    if (!error) {
      fetchTasks()
    }
  }

  // Iniciar edición
  const startEditing = (task) => {
    setEditingTask(task.id)
    setEditTitle(task.title)
  }

  // Guardar edición
  const saveEdit = async (id) => {
    if (!editTitle.trim()) return

    const { error } = await supabase
      .from("task")
      .update({ title: editTitle })
      .eq("id", id)

    if (!error) {
      setEditingTask(null)
      setEditTitle("")
      fetchTasks()
    }
  }

  // Asignar categoría a tarea
  const assignCategory = async (taskId, categoryId) => {
    const { error } = await supabase
      .from("task_categories")
      .insert([
        { task_id: taskId, category_id: categoryId }
      ])

    if (!error) {
      fetchTasks()
    }
  }

  // Quitar categoría de tarea
  const removeCategory = async (taskId, categoryId) => {
    const { error } = await supabase
      .from("task_categories")
      .delete()
      .match({ task_id: taskId, category_id: categoryId })

    if (!error) {
      fetchTasks()
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session)
      }
    )

    return () => {
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (session) {
      fetchTasks()
      fetchCategories()
    } else {
      setTasks([])
      setCategories([])
    }
  }, [session])

  // Suscripción en tiempo real
  useEffect(() => {
    if (!session) return

    const subscription = supabase
      .channel('tasks-channel')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'task',
          filter: `user_id=eq.${session.user.id}`
        },
        () => {
          fetchTasks()
        }
      )
      .subscribe()

    const categoriesSubscription = supabase
      .channel('categories-channel')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'categories',
          filter: `user_id=eq.${session.user.id}`
        },
        () => {
          fetchCategories()
        }
      )
      .subscribe()

    return () => {
      subscription.unsubscribe()
      categoriesSubscription.unsubscribe()
    }
  }, [session])

  const handleRegister = async () => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
    })

    if (error) alert(error.message)
    else alert("Revisa tu correo para confirmar la cuenta")
  }

  const handleLogin = async () => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) alert(error.message)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
  }

  // Filtrar tareas
  const filteredTasks = tasks.filter(task => {
    if (filter === "pending") return !task.completed
    if (filter === "completed") return task.completed
    return true
  }).filter(task => {
    if (selectedCategory === "all") return true
    return task.categories.some(c => c.id === parseInt(selectedCategory))
  })

  // Estadísticas
  const completedTasks = tasks.filter(t => t.completed).length
  const pendingTasks = tasks.filter(t => !t.completed).length

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      {!session ? (
        // Vista de login/registro (igual que antes)
        <div className="flex flex-col items-center justify-center min-h-screen p-4">
          <h1 className="text-3xl font-bold mb-8">TaskFlow</h1>
          <p className="text-gray-400 mb-4">Organiza tus tareas en la nube</p>
          
          <div className="bg-gray-800 p-6 rounded-lg w-full max-w-md">
            <h2 className="text-xl mb-4">Accede a tu cuenta</h2>
            
            <input
              className="p-3 rounded bg-gray-700 text-white w-full mb-3"
              type="email"
              placeholder="Correo electrónico"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <input
              className="p-3 rounded bg-gray-700 text-white w-full mb-4"
              type="password"
              placeholder="Contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <div className="flex gap-3">
              <button
                onClick={handleLogin}
                className="flex-1 bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded text-white font-semibold"
              >
                Iniciar sesión
              </button>
              <button
                onClick={handleRegister}
                className="flex-1 bg-green-600 hover:bg-green-700 px-4 py-2 rounded text-white font-semibold"
              >
                Registrarse
              </button>
            </div>
          </div>
        </div>
      ) : (
        // Vista de tareas con categorías
        <div className="container mx-auto p-4 max-w-6xl">
          {/* Header */}
          <div className="flex justify-between items-center mb-6">
            <div>
              <h1 className="text-3xl font-bold">TaskFlow 📝</h1>
              <p className="text-gray-400">{session.user.email}</p>
            </div>
            <button
              onClick={handleLogout}
              className="bg-red-600 hover:bg-red-700 px-4 py-2 rounded text-white"
            >
              Cerrar sesión
            </button>
          </div>

          {/* Stats Dashboard */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div className="bg-gray-800 p-4 rounded-lg">
              <p className="text-gray-400 text-sm">Total tareas</p>
              <p className="text-3xl font-bold">{tasks.length}</p>
            </div>
            <div className="bg-gray-800 p-4 rounded-lg">
              <p className="text-gray-400 text-sm">Completadas</p>
              <p className="text-3xl font-bold text-green-500">{completedTasks}</p>
            </div>
            <div className="bg-gray-800 p-4 rounded-lg">
              <p className="text-gray-400 text-sm">Pendientes</p>
              <p className="text-3xl font-bold text-yellow-500">{pendingTasks}</p>
            </div>
          </div>

          {/* Categorías Section */}
          <div className="bg-gray-800 rounded-lg p-4 mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl">Categorías</h2>
              <div className="flex gap-2">
                <input
                  className="p-2 rounded bg-gray-700 text-white"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="Nueva categoría"
                />
                <button
                  onClick={addCategory}
                  className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded"
                >
                  Agregar
                </button>
              </div>
            </div>
            
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setSelectedCategory("all")}
                className={`px-3 py-1 rounded-full ${
                  selectedCategory === "all" 
                    ? "bg-blue-600" 
                    : "bg-gray-700 hover:bg-gray-600"
                }`}
              >
                Todas
              </button>
              {categories.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1 rounded-full flex items-center gap-1`}
                  style={{
                    backgroundColor: selectedCategory === cat.id ? cat.color : '#374151',
                    color: 'white'
                  }}
                >
                  <span>{cat.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Filtros */}
          <div className="flex gap-2 mb-4">
            <button
              onClick={() => setFilter("all")}
              className={`px-4 py-2 rounded ${
                filter === "all" ? "bg-blue-600" : "bg-gray-700"
              }`}
            >
              Todas
            </button>
            <button
              onClick={() => setFilter("pending")}
              className={`px-4 py-2 rounded ${
                filter === "pending" ? "bg-yellow-600" : "bg-gray-700"
              }`}
            >
              Pendientes
            </button>
            <button
              onClick={() => setFilter("completed")}
              className={`px-4 py-2 rounded ${
                filter === "completed" ? "bg-green-600" : "bg-gray-700"
              }`}
            >
              Completadas
            </button>
          </div>

          {/* Add Task Button */}
          {!showAddForm ? (
            <button
              onClick={() => setShowAddForm(true)}
              className="w-full bg-green-600 hover:bg-green-700 p-4 rounded-lg mb-4 font-semibold"
            >
              + Agregar nueva tarea
            </button>
          ) : (
            <div className="bg-gray-800 rounded-lg p-4 mb-4">
              <h3 className="text-lg mb-3">Nueva tarea</h3>
              <input
                className="w-full p-3 rounded bg-gray-700 text-white mb-3"
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                placeholder="Título de la tarea"
              />
              <textarea
                className="w-full p-3 rounded bg-gray-700 text-white mb-3"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Descripción (opcional)"
                rows="2"
              />
              <input
                type="date"
                className="w-full p-3 rounded bg-gray-700 text-white mb-3"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
              />
              <div className="flex gap-2">
                <button
                  onClick={addTask}
                  className="flex-1 bg-green-600 hover:bg-green-700 p-2 rounded"
                >
                  Guardar
                </button>
                <button
                  onClick={() => setShowAddForm(false)}
                  className="flex-1 bg-gray-600 hover:bg-gray-700 p-2 rounded"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Tasks List */}
          <div className="bg-gray-800 rounded-lg p-4">
            <h2 className="text-xl mb-4">Lista de tareas ({filteredTasks.length})</h2>
            
            {loading ? (
              <p className="text-center text-gray-400 py-4">Cargando tareas...</p>
            ) : filteredTasks.length === 0 ? (
              <p className="text-center text-gray-400 py-4">
                No hay tareas para mostrar
              </p>
            ) : (
              <ul className="space-y-3">
                {filteredTasks.map((task) => (
                  <li
                    key={task.id}
                    className="bg-gray-700 p-4 rounded-lg"
                  >
                    {editingTask === task.id ? (
                      // Modo edición
                      <div className="flex gap-2">
                        <input
                          className="flex-1 p-2 rounded bg-gray-600 text-white"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          autoFocus
                        />
                        <button
                          onClick={() => saveEdit(task.id)}
                          className="bg-green-600 px-3 py-1 rounded text-sm"
                        >
                          Guardar
                        </button>
                        <button
                          onClick={() => setEditingTask(null)}
                          className="bg-gray-600 px-3 py-1 rounded text-sm"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Título y checkbox */}
                        <div className="flex items-start gap-3 mb-2">
                          <input
                            type="checkbox"
                            checked={task.completed}
                            onChange={() => toggleTask(task.id, task.completed)}
                            className="w-5 h-5 mt-1 cursor-pointer"
                          />
                          <div className="flex-1">
                            <h3 className={`font-semibold ${task.completed ? "line-through text-gray-400" : ""}`}>
                              {task.title}
                            </h3>
                            {task.description && (
                              <p className="text-gray-400 text-sm mt-1">{task.description}</p>
                            )}
                            {task.due_date && (
                              <p className="text-xs text-gray-500 mt-1">
                                📅 {new Date(task.due_date).toLocaleDateString()}
                              </p>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => startEditing(task)}
                              className="text-blue-400 hover:text-blue-300"
                              title="Editar"
                            >
                              ✏️
                            </button>
                            <button
                              onClick={() => deleteTask(task.id)}
                              className="text-red-400 hover:text-red-300"
                              title="Eliminar"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>

                        {/* Categorías de la tarea */}
                        <div className="flex flex-wrap gap-2 mt-2 ml-8">
                          {task.categories.map(cat => (
                            <span
                              key={cat.id}
                              className="px-2 py-1 rounded-full text-xs flex items-center gap-1"
                              style={{ backgroundColor: cat.color }}
                            >
                              {cat.name}
                              <button
                                onClick={() => removeCategory(task.id, cat.id)}
                                className="ml-1 hover:text-red-300"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                          
                          {/* Selector de categorías */}
                          {categories.length > 0 && (
                            <select
                              onChange={(e) => {
                                if (e.target.value) {
                                  assignCategory(task.id, parseInt(e.target.value))
                                  e.target.value = ""
                                }
                              }}
                              className="bg-gray-600 text-white text-xs rounded px-2 py-1"
                              value=""
                            >
                              <option value="" disabled>+ Agregar categoría</option>
                              {categories
                                .filter(cat => !task.categories.some(tc => tc.id === cat.id))
                                .map(cat => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.name}
                                  </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default App
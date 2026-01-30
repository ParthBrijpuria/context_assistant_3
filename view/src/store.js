import { create } from 'zustand';

const useStore = create((set) => ({
    // Sidebar state
    sidebar: {
        is_open: true,
        width: 320
    },
    toggleSidebar: () => set((state) => ({
        sidebar: { ...state.sidebar, is_open: !state.sidebar.is_open }
    })),

    // Workspace state
    workspace: {
        files: [],
        selected_file: null
    },
    addFiles: (files) => set((state) => ({
        workspace: { ...state.workspace, files: [...state.workspace.files, ...files] }
    })),
    removeFile: (file_id) => set((state) => ({
        workspace: {
            ...state.workspace,
            files: state.workspace.files.filter(f => f.id !== file_id)
        }
    })),
    updateFile: (file_id, updates) => set((state) => ({
        workspace: {
            ...state.workspace,
            files: state.workspace.files.map(f => f.id === file_id ? { ...f, ...updates } : f)
        }
    })),
    selectFile: (file_id) => set((state) => ({
        workspace: { ...state.workspace, selected_file: file_id }
    })),

    // Chat state
    chat: {
        messages: [],
        is_thinking: false
    },
    addMessage: (message) => set((state) => ({
        chat: { ...state.chat, messages: [...state.chat.messages, message] }
    })),
    setThinking: (is_thinking) => set((state) => ({
        chat: { ...state.chat, is_thinking }
    })),
    clearChat: () => set((state) => ({
        chat: { ...state.chat, messages: [] }
    }))
}));

export default useStore;

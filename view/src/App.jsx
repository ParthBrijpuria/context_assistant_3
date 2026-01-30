import React, { useEffect } from 'react';
import useStore from './store';
import TopBar from './components/TopBar';
import Sidebar from './components/Sidebar';
import Workspace from './components/Workspace';

export default function App() {
    const { sidebar, addFiles, removeFile, updateFile, addMessage, setThinking } = useStore();

    useEffect(() => {
        // Setup IPC listeners
        const cleanups = [];

        // File imported
        cleanups.push(window.electronAPI.on('file:imported', (data) => {
            console.log('Files imported:', data);
            addFiles(data);
        }));

        // File indexed
        cleanups.push(window.electronAPI.on('file:indexed', (data) => {
            console.log('File indexed:', data);
            updateFile(data.file_id, { indexed_at: data.timestamp, status: 'indexed' });
        }));

        // File removed
        cleanups.push(window.electronAPI.on('file:removed', (data) => {
            console.log('File removed:', data);
            removeFile(data.file_id);
        }));

        // Chat response
        cleanups.push(window.electronAPI.on('chat:response', (data) => {
            console.log('Chat response:', data);
            addMessage({ role: 'assistant', content: data.message, timestamp: Date.now() });
            setThinking(false);
        }));

        // Chat thinking
        cleanups.push(window.electronAPI.on('chat:thinking', (data) => {
            console.log('Thinking:', data.status);
            setThinking(data.status);

            // Failsafe: timeout after 15s to prevent infinite spinner
            if (data.status) {
                setTimeout(() => {
                    const { chat, setThinking } = useStore.getState();
                    if (chat.is_thinking) {
                        console.warn('Thinking timeout - resetting state');
                        setThinking(false);
                    }
                }, 15000);
            }
        }));

        // Keyboard shortcuts
        const handleKeyboard = (e) => {
            // Cmd/Ctrl + B: Toggle sidebar
            if ((e.metaKey || e.ctrlKey) && e.key === 'b') {
                e.preventDefault();
                useStore.getState().toggleSidebar();
            }

            // Cmd/Ctrl + I: Import files
            if ((e.metaKey || e.ctrlKey) && e.key === 'i') {
                e.preventDefault();
                window.electronAPI.importFiles();
            }

            // Cmd/Ctrl + K: Focus chat (handled in Sidebar)
        };

        window.addEventListener('keydown', handleKeyboard);
        cleanups.push(() => window.removeEventListener('keydown', handleKeyboard));

        // Cleanup all listeners on unmount
        return () => cleanups.forEach(cleanup => cleanup());
    }, [addFiles, removeFile, updateFile, addMessage, setThinking]);

    return (
        <div className="h-screen bg-gradient-to-br from-zinc-900 via-black to-zinc-900 text-white overflow-hidden">
            <TopBar />
            <Sidebar />
            <Workspace />
        </div>
    );
}

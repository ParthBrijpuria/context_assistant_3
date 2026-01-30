import React from 'react';
import useStore from '../store';
import FileCard from './FileCard';

export default function Workspace() {
    const { sidebar, workspace } = useStore();

    // Auto-scroll to selected file
    React.useEffect(() => {
        if (workspace.selected_file) {
            const el = document.getElementById(`file-card-${workspace.selected_file}`);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }
    }, [workspace.selected_file]);

    // ... existing handlers ...

    const handleImportFiles = async () => {
        await window.electronAPI.importFiles();
    };

    const handleImportFolder = async () => {
        await window.electronAPI.importFolder();
    };

    return (
        <div className={`
      transition-all duration-300 pt-14
      ${sidebar.is_open ? 'ml-80' : 'ml-0'}
      h-screen overflow-y-auto
    `}>
            {/* ... header ... */}
            <div className="p-8">
                <div className="mb-6 flex items-center justify-between">
                    <div>
                        <h1 className="text-2xl font-bold">Workspace</h1>
                        <p className="text-white/60 text-sm mt-1">
                            Manage your indexed files and folders
                        </p>
                    </div>

                    <div className="flex gap-2">
                        <button
                            onClick={handleImportFiles}
                            className="glassmorphism glassmorphism-hover px-4 py-2 rounded-lg flex items-center gap-2"
                            title="Import Files (Cmd+I)"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                            <span className="text-sm">Add Files</span>
                        </button>

                        <button
                            onClick={handleImportFolder}
                            className="glassmorphism glassmorphism-hover px-4 py-2 rounded-lg flex items-center gap-2"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                            </svg>
                            <span className="text-sm">Add Folder</span>
                        </button>
                    </div>
                </div>

                {workspace.files.length === 0 ? (
                    <div className="flex items-center justify-center h-[calc(100vh-200px)]">
                        <div className="text-center">
                            <div className="w-24 h-24 mx-auto mb-6 glassmorphism rounded-2xl flex items-center justify-center">
                                <svg className="w-12 h-12 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                                </svg>
                            </div>
                            <h2 className="text-xl font-semibold mb-2">No files yet</h2>
                            <p className="text-white/60 text-sm mb-6">
                                Import files or folders to get started
                            </p>
                            <div className="flex gap-3 justify-center">
                                <button
                                    onClick={handleImportFiles}
                                    className="glassmorphism glassmorphism-hover px-6 py-3 rounded-xl"
                                >
                                    + Add Files
                                </button>
                                <button
                                    onClick={handleImportFolder}
                                    className="glassmorphism glassmorphism-hover px-6 py-3 rounded-xl"
                                >
                                    + Add Folder
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {workspace.files.map(file => (
                            <FileCard
                                key={file.id}
                                file={file}
                                isSelected={workspace.selected_file === file.id}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

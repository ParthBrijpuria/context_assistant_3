import React, { useState } from 'react';

function formatRelativeTime(timestamp) {
    const seconds = Math.floor((Date.now() - timestamp) / 1000);

    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
}

export default function FileCard({ file, isSelected }) {
    const [isHovered, setIsHovered] = useState(false);

    const handleReindex = () => {
        window.electronAPI.reindexFile(file.id);
    };

    const handleRemove = () => {
        if (confirm(`Remove "${file.name}" from workspace?`)) {
            window.electronAPI.removeFile(file.id);
        }
    };

    const getFileIcon = () => {
        if (file.type === 'folder') {
            return (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                </svg>
            );
        }
        return (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
        );
    };

    return (
        <div
            id={`file-card-${file.id}`}
            className={`glassmorphism p-4 rounded-xl hover:bg-white/10 group transition cursor-pointer
            ${isSelected ? 'ring-2 ring-blue-500 bg-blue-500/10' : ''}
            `}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
        >
            <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="text-white/60">
                        {getFileIcon()}
                    </div>
                    <div className="min-w-0 flex-1">
                        <h3 className="font-medium text-white truncate">{file.name}</h3>
                        <p className="text-xs text-white/40 truncate">{file.path}</p>
                    </div>
                </div>

                <div className={`
          flex gap-1 transition-opacity
          ${isHovered ? 'opacity-100' : 'opacity-0'}
        `}>
                    <button
                        onClick={handleReindex}
                        className="p-1.5 hover:bg-white/20 rounded transition"
                        title="Re-index"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                    </button>
                    <button
                        onClick={handleRemove}
                        className="p-1.5 hover:bg-red-500/20 rounded transition text-red-400"
                        title="Remove"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                    </button>
                </div>
            </div>

            <div className="flex items-center justify-between text-xs">
                <span className="text-white/60">
                    {file.indexed_at ? formatRelativeTime(file.indexed_at) : 'Not indexed'}
                </span>
                {file.status && (
                    <span className={`
            px-2 py-0.5 rounded-full
            ${file.status === 'indexed' ? 'bg-green-500/20 text-green-400' : ''}
            ${file.status === 'indexing' ? 'bg-blue-500/20 text-blue-400' : ''}
            ${file.status === 'error' ? 'bg-red-500/20 text-red-400' : ''}
          `}>
                        {file.status}
                    </span>
                )}
            </div>
        </div>
    );
}

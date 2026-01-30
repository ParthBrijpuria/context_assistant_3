# %% imports
import sys
import json
import time
import os
import threading
import queue
import traceback
from pathlib import Path

# Lightweight local embeddings
from sentence_transformers import SentenceTransformer

# LanceDB for vector storage
import lancedb

# %% config
DB_PATH = os.path.join(os.path.dirname(__file__), ".context_data")
# Using a slightly larger model for better semantic understanding if available, 
# but staying with MiniLM for speed/local constraints as per Phase 2.
EMBEDDING_MODEL = "all-MiniLM-L6-v2" 

# Text extensions allowed for indexing and summarization
ALLOWED_EXTENSIONS = ('.py', '.js', '.jsx', '.ts', '.tsx', '.txt', '.md', '.json', '.html', '.css', '.csv')

# Category mapping
CATEGORY_MAP = {
    'code': {'.py', '.js', '.jsx', '.ts', '.tsx', '.java', '.c', '.cpp', '.h', '.go', '.rs', '.php', '.rb'},
    'config': {'.json', '.yaml', '.yml', '.toml', '.ini', '.env', '.gitignore', '.conf'},
    'data': {'.csv', '.sql', '.db', '.sqlite', '.parquet'},
    'doc': {'.md', '.txt', '.pdf', '.docx', '.rst'},
    'web': {'.html', '.css', '.scss', '.less', '.xml'},
    'asset': {'.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.mp3', '.mp4', '.wav'}
}

# %% init
sys.stderr.write("Python worker starting...\n")
sys.stderr.flush()

# Load embedding model
try:
    model = SentenceTransformer(EMBEDDING_MODEL)
    sys.stderr.write(f"Loaded embedding model: {EMBEDDING_MODEL}\n")
except Exception as e:
    sys.stderr.write(f"Error loading model: {str(e)}\n")
    model = None

# Open/create database
try:
    db = lancedb.connect(DB_PATH)
    sys.stderr.write(f"Connected to LanceDB at {DB_PATH}\n")
except Exception as e:
    sys.stderr.write(f"Error connecting to DB: {str(e)}\n")
    db = None

# Global registries
FILE_REGISTRY = {}
INDEX_QUEUE = queue.Queue()
CHAT_CANCEL_FLAG = threading.Event()

# %% helper_functions
def send_message(msg_type, data):
    """Send JSON message to stdout (thread-safe)"""
    try:
        msg = {"type": msg_type, "data": data}
        sys.stdout.write(json.dumps(msg) + "\n")
        sys.stdout.flush()
    except Exception as e:
        sys.stderr.write(f"send_message_error: {str(e)}\n")

def send_error(context, message):
    """Send error message"""
    send_message("error", {
        "context": context,
        "message": message,
        "timestamp": time.time()
    })

def get_embedding(text):
    """Get embedding vector for text"""
    if not model:
        return None
    try:
        return model.encode(text).tolist()
    except Exception as e:
        sys.stderr.write(f"embedding_error: {str(e)}\n")
        return None

def is_text_file(path):
    """Check if file is supported text format"""
    return str(path).lower().endswith(ALLOWED_EXTENSIONS)

def infer_category(path):
    """Infer file category from extension"""
    ext = os.path.splitext(path)[1].lower()
    if path.endswith('.gitignore') or path.endswith('.env'):
        return 'config'
        
    for cat, exts in CATEGORY_MAP.items():
        if ext in exts:
            return cat
    return 'other'

# %% indexing_logic
def process_indexing_queue():
    """Background worker to process file indexing tasks"""
    while True:
        try:
            task = INDEX_QUEUE.get()
            if task is None:
                break
            
            msg_type, payload = task
            
            if msg_type == 'add':
                index_file(payload)
            elif msg_type == 'remove':
                remove_file(payload)
            
            INDEX_QUEUE.task_done()
        except Exception as e:
            sys.stderr.write(f"indexing_queue_error: {str(e)}\n")

def index_file(payload):
    """Actual heavy indexing logic"""
    file_id = payload.get('file_id')
    path = payload.get('path')
    
    try:
        sys.stderr.write(f"Indexing started: {path}\n")
        
        file_size = 0
        if os.path.isfile(path):
            file_size = os.path.getsize(path)
            
        category = infer_category(path)
        is_binary = category == 'asset' or not is_text_file(path)
        
        # Determine if we should read content
        # Only read if supported text and not explicit binary
        should_read = is_text_file(path) and not is_binary
        
        content = ""
        
        # Update registry immediately (Memory Layer)
        FILE_REGISTRY[file_id] = {
            "path": path,
            "size": file_size,
            "category": category,
            "binary": is_binary,
            "indexed_at": time.time(),
            "status": "indexing" 
        }

        if not should_read:
            sys.stderr.write(f"Skipping content read for: {path} ({category})\n")
            FILE_REGISTRY[file_id]["status"] = "indexed"
            send_message("file_indexed", {
                "file_id": file_id,
                "status": "indexed", 
                "timestamp": time.time()
            })
            return

        # Read content
        if os.path.isfile(path):
            with open(path, 'r', encoding='utf-8', errors='ignore') as f:
                content = f.read()[:10000] # Bounded read
        elif os.path.isdir(path):
            FILE_REGISTRY[file_id]["category"] = "folder"
            IGNORED_DIRS = {'.git', 'node_modules', 'venv', '.venv', '__pycache__', 'dist', 'build', '.next', '.idea', '.vscode'}
            
            for root, dirs, files in os.walk(path):
                # Modify dirs in-place to skip ignored directories
                dirs[:] = [d for d in dirs if d not in IGNORED_DIRS]
                
                for file in files:
                    if file.lower().endswith(ALLOWED_EXTENSIONS):
                        file_path = os.path.join(root, file)
                        try:
                            with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
                                # Start of file marker logic
                                content += f"\n\n# {file_path}\n" + f.read()[:2000]
                        except:
                            pass
        
        # Get embedding
        if content.strip():
            vector = get_embedding(content)
            if vector and db:
                data = [{
                    "file_id": file_id,
                    "path": path,
                    "content": content[:2000], 
                    "vector": vector,
                    "timestamp": time.time()
                }]
                
                if "files" not in db.list_tables():
                    db.create_table("files", data)
                else:
                    tbl = db.open_table("files")
                    tbl.add(data)
        
        # Finalize registry status
        FILE_REGISTRY[file_id]["status"] = "indexed"
        
        send_message("file_indexed", {
            "file_id": file_id,
            "status": "indexed",
            "timestamp": time.time()
        })
        sys.stderr.write(f"Indexing done: {path}\n")
        
    except Exception as e:
         sys.stderr.write(f"index_file_error: {str(e)}\n")
         if file_id in FILE_REGISTRY:
             FILE_REGISTRY[file_id]["status"] = "error"
             
         send_message("file_indexed", {
            "file_id": file_id,
            "status": "error",
            "error": str(e)
        })

def remove_file(payload):
    """Remove file from index"""
    file_id = payload.get('file_id')
    try:
        if file_id in FILE_REGISTRY:
            del FILE_REGISTRY[file_id]
            
        if db and "files" in db.list_tables():
            tbl = db.open_table("files")
            tbl.delete(f"file_id = '{file_id}'")
            
        send_message("file_removed", {"file_id": file_id})
        
    except Exception as e:
        sys.stderr.write(f"remove_file_error: {str(e)}\n")

# %% intent_logic
def detect_intent(query):
    """
    Heuristic intent detection.
    Returns: (intent, confidence)
    """
    query_lower = query.lower()
    
    # 0. Workspace Stats / Project Info
    if any(k in query_lower for k in ['workspace', 'project info', 'what files', 'overview', 'stats']):
        return 'workspace_stats', 0.95
        
    # 0.5 Category Query
    if any(k in query_lower for k in ['config files', 'code files', 'documents', 'images', 'data files']):
        return 'category_query', 0.9
    
    # 1. Summarization
    if any(k in query_lower for k in ['summarize', 'explain', 'what is in', 'read']):
        return 'summarize_file', 0.9
        
    # 2. Search / Finding
    if any(k in query_lower for k in ['search', 'find', 'locate', 'where is', 'look for']):
        return 'search_files', 0.9
        
    # 3. Listing (explicit)
    if any(k in query_lower for k in ['list files', 'show files', 'index']):
        return 'list_files', 0.9
        
    # 4. Contextual Search
    if any(k in query_lower for k in ['code', 'function', 'class', 'import', 'def ']):
        return 'search_files', 0.7
        
    # 5. Default
    return 'general_chat', 0.5

# %% chat_logic
def handle_chat(msg):
    """Orchestrator for chat requests"""
    query = msg.get('query', '')
    CHAT_CANCEL_FLAG.clear()
    
    sys.stderr.write(f"Chat request: {query}\n")
    
    try:
        # 1. Detect Intent
        intent, confidence = detect_intent(query)
        sys.stderr.write(f"Intent detected: {intent} ({confidence})\n")
        
        response = {
            "answer": "",
            "sources": [],
            "intent": intent
        }
        
        # 2. Route
        if intent == 'workspace_stats':
            response = run_workspace_stats()
        elif intent == 'category_query':
            response = run_category_query(query)
        elif intent == 'search_files':
            response = run_search_intent(query)
        elif intent == 'summarize_file':
            response = run_summarize_intent(query)
        elif intent == 'list_files':
            response = run_list_intent()
        else:
            response = run_general_chat(query)
            
        # 3. Send Response (TERMINAL)
        if not CHAT_CANCEL_FLAG.is_set():
            send_message("chat_response", response)
        else:
            send_message("chat_cancelled", {})
            
    except Exception as e:
        sys.stderr.write(f"Chat error: {str(e)}\n")
        # Ensure terminal error response
        send_error("chat", f"Internal error processing request: {str(e)}")

def run_workspace_stats():
    """Analyze workspace metadata"""
    if not FILE_REGISTRY:
        return {"answer": "Your workspace is empty. Add files to get started.", "sources": []}
        
    total_files = len(FILE_REGISTRY)
    categories = {}
    
    for meta in FILE_REGISTRY.values():
        cat = meta.get('category', 'other')
        categories[cat] = categories.get(cat, 0) + 1
        
    breakdown = "\n".join([f"- **{cat.title()}**: {count}" for cat, count in categories.items()])
    
    answer = f"**Workspace Overview**\n\nI am tracking **{total_files}** files in this workspace.\n\n{breakdown}"
    
    return {"answer": answer, "sources": []}

def run_category_query(query):
    """Filter files by category"""
    query_lower = query.lower()
    target_cat = None
    
    # Map query terms to categories
    if 'config' in query_lower: target_cat = 'config'
    elif 'code' in query_lower: target_cat = 'code'
    elif 'doc' in query_lower: target_cat = 'doc'
    elif 'image' in query_lower or 'asset' in query_lower: target_cat = 'asset'
    elif 'data' in query_lower: target_cat = 'data'
    elif 'web' in query_lower: target_cat = 'web'
    
    if not target_cat:
        return {"answer": "I wasn't sure which category needed. Try asking for 'config files', 'code files', or 'documents'.", "sources": []}
        
    matches = []
    for fid, meta in FILE_REGISTRY.items():
        if meta.get('category') == target_cat:
            matches.append(meta)
            
    if not matches:
        return {"answer": f"I didn't find any **{target_cat}** files in the index.", "sources": []}
        
    file_list = "\n".join([f"- {os.path.basename(m['path'])}" for m in matches[:10]])
    if len(matches) > 10:
        file_list += f"\n...and {len(matches) - 10} more."
        
    return {"answer": f"Found **{len(matches)}** {target_cat} files:\n\n{file_list}", "sources": []}

def run_search_intent(query):
    """Execute search and return structured response"""
    sources = []
    context_text = ""
    
    if db and "files" in db.list_tables():
        vec = get_embedding(query)
        if vec:
            results = db.open_table("files").search(vec).limit(5).to_list()
            for r in results:
                sources.append({
                    "file_id": r['file_id'],
                    "path": r['path'],
                    "relevance": 1.0 - float(r['_distance']),
                    "snippet": r['content'][:200]
                })
                context_text += f"- {r['path']}\n"
    
    if sources:
        answer = f"I found {len(sources)} relevant files for your search:\n\n"
        for s in sources:
            answer += f"**{os.path.basename(s['path'])}**\n> {s['snippet']}...\n\n"
    else:
        answer = f"I searched your indexed files but couldn't find anything matching '{query}'."
        
    return {"answer": answer, "sources": sources}

def run_summarize_intent(query):
    """Summarize specific file (bounded)"""
    sources = []
    
    target_file = None
    query_lower = query.lower()
    
    # 1. Direct path/name match
    for meta in FILE_REGISTRY.values():
        path = meta['path']
        name = os.path.basename(path).lower()
        if name in query_lower:
            target_file = meta
            break
            
    # 2. Fallback to vector search handled carefully
    if not target_file:
         if db and "files" in db.list_tables():
            vec = get_embedding(query)
            if vec:
                results = db.open_table("files").search(vec).limit(1).to_list()
                if results:
                    fid = results[0]['file_id']
                    if fid in FILE_REGISTRY:
                        target_file = FILE_REGISTRY[fid]

    if target_file:
        # CHECK GUARDRAIL
        if target_file.get('binary'):
            return {
                "answer": f"I cannot summarize **{os.path.basename(target_file['path'])}** because it is a binary file ({target_file.get('category')}).", 
                "sources": []
            }
            
        path = target_file['path']
        if not is_text_file(path):
             return {
                "answer": f"I cannot summarize **{os.path.basename(path)}** because it format is not supported for reading.", 
                "sources": []
            }

        content = ""
        # Prefer DB
        if db:
             try:
                 with open(path, 'r', encoding='utf-8', errors='ignore') as f:
                     content = f.read()[:2000]
             except:
                 pass
        
        if not content:
             return {"answer": f"Could not read content of {os.path.basename(path)}.", "sources": []}

        lines = content.split('\n')
        stats = f"Lines: {len(lines)}, Chars: {len(content)}"
        summary = f"**Summary of {os.path.basename(path)}**\n\n{stats}\n\n**Preview:**\n```\n{content[:500]}...\n```"
        
        sources.append({
            "file_id": list(FILE_REGISTRY.keys())[list(FILE_REGISTRY.values()).index(target_file)],
            "path": path,
            "relevance": 1.0
        })
        return {"answer": summary, "sources": sources}

    return {"answer": "I couldn't identify which file you want to summarize. Please specify a valid file name.", "sources": []}

def run_list_intent():
    """List all indexed files"""
    count = len(FILE_REGISTRY)
    if count == 0:
         return {"answer": "Use the 'Add Files' button to add content to your workspace.", "sources": []}
         
    files_list = ""
    for fid, meta in FILE_REGISTRY.items():
        is_bin = " (Binary)" if meta.get('binary') else ""
        cat = meta.get('category', '')
        files_list += f"- {os.path.basename(meta['path'])} [{cat}]{is_bin}\n"
        
    answer = f"**Indexed Files ({count})**:\n\n{files_list}"
    return {"answer": answer, "sources": []}

def run_general_chat(query):
    """Safe general chat fallback"""
    return {
        "answer": "I can help you manage and search your local files. Try asking me:\n\n- **Workspace stats:** 'What is in this workspace?'\n- **Category search:** 'Show me config files'\n- **Search:** 'Search for auth'\n- **Summarize:** 'Summarize app.js'",
        "sources": []
    }

def handle_search(msg):
    """Handle instant search (legacy/sidebar)"""
    query = msg.get('query', '')
    try:
        results = []
        if db and "files" in db.list_tables():
            vec = get_embedding(query)
            if vec:
                hits = db.open_table("files").search(vec).limit(5).to_list()
                for h in hits:
                     results.append({
                        "file_id": h.get("file_id"),
                        "path": h.get("path"),
                        "score": float(h.get("_distance", 0)),
                        "snippet": h.get("content", "")[:100]
                    })
        send_message("search_results", results)
    except Exception as e:
        send_error("search", str(e))

# %% main_loop
def main():
    # Start background indexer
    indexer_thread = threading.Thread(target=process_indexing_queue, daemon=True)
    indexer_thread.start()
    
    sys.stderr.write("Python worker ready (Phase 4).\n")
    
    while True:
        try:
            line = sys.stdin.readline()
            if not line: break
            
            msg = json.loads(line.strip())
            msg_type = msg.get('type')
            
            if msg_type == 'file_add':
                INDEX_QUEUE.put(('add', msg))
            
            elif msg_type == 'file_remove':
                INDEX_QUEUE.put(('remove', msg))
            
            elif msg_type == 'file_reindex':
                 INDEX_QUEUE.put(('remove', msg))
                 INDEX_QUEUE.put(('add', msg))
            
            elif msg_type == 'chat':
                threading.Thread(target=handle_chat, args=(msg,), daemon=True).start()
            
            elif msg_type == 'chat_cancel':
                CHAT_CANCEL_FLAG.set()
                sys.stderr.write("Chat cancellation requested\n")
            
            elif msg_type == 'search':
                handle_search(msg)

        except json.JSONDecodeError:
            pass
        except Exception as e:
            sys.stderr.write(f"Main loop error: {str(e)}\n")

if __name__ == "__main__":
    main()

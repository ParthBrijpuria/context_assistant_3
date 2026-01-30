# %% imports
import sys
import json
import lancedb
import numpy as np
import os
import time
from collections import Counter
import requests

# %% config
# Ensure absolute path irrespective of CWD
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, '.context_data')
db = lancedb.connect(DB_PATH)

# Using Groq API (OpenAI-compatible, extremely fast)
import requests
GROQ_API_KEY = os.environ.get("GROQ_API_KEY")
GROQ_BASE_URL = "https://api.groq.com/openai/v1"

# Model - Groq offers fast, free models
# Options: "llama-3.1-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"
CHAT_MODEL = "llama-3.1-8b-instant"  # Fastest model

# Initialize table
try:
    tbl = db.open_table("files")
except:
    pass 

# %% core_logic
def get_embedding(text):
    try:
        # Retry logic for rate limits
        for i in range(3):
            try:
                # feature_extraction returns a list of list (if batch) or list (if single)
                # We need to flatten or pick the first one if wrapped.
                output = client.feature_extraction(text, model=EMBED_MODEL)
                
                # Check if output is a numpy array or list
                if isinstance(output, np.ndarray):
                    return output.tolist()
                return output
            except Exception as e:
                if "429" in str(e) or "503" in str(e):
                    time.sleep(2)
                    continue
                raise e
        return []
    except Exception as e:
        sys.stderr.write(f"embed_error: {str(e)}\n")
        return []

def add_to_index(path_str, content, timestamp=time.time()):
    try:
        if not content:
            return 
            
        vector = get_embedding(content)
        if not vector:
            return

        data = [{
            "path": path_str,
            "content": content,
            "vector": vector,
            "timestamp": float(timestamp)
        }]
        
        # Check if table exists, if not create, else add
        if "files" not in db.table_names():
            tbl = db.create_table("files", data)
        else:
            tbl = db.open_table("files")
            try:
                # Append
                tbl.add(data)
            except Exception as e:
                # If dimension mismatch (old 768 from nomic vs 384 from MiniLM)
                if "dimension mismatch" in str(e).lower():
                    sys.stderr.write("dimension_mismatch_resetting_db\n")
                    db.drop_table("files")
                    tbl = db.create_table("files", data)
                else:
                    raise e
            
        send_message("indexing_status", False)
        identify_current_project()
        
    except Exception as e:
        sys.stderr.write(f"index_error: {str(e)}\n")


def generate_flash_answer(query, path_str):
    try:
        if not os.path.exists(path_str):
            return 

        with open(path_str, 'r', encoding='utf-8', errors='ignore') as f:
            content = f.read(1500)
        
        messages = [
            {"role": "system", "content": "You are a helpful assistant. Answer the query based on the content provided in one short sentence."},
            {"role": "user", "content": f"Content: {content}\n\nQuery: {query}"}
        ]
        
        try:
            response = client.chat_completion(messages=messages, model=SUMMARY_MODEL, max_tokens=50)
            answer = response.choices[0].message.content.strip()
            send_message("flash_summary", answer)
        except Exception as e:
            if "429" in str(e):
                send_message("flash_summary", "Brain is resting... (Rate Limit)")
            else:
                 sys.stderr.write(f"gen_error: {str(e)}\n")

    except Exception as e:
        sys.stderr.write(f"rag_error: {str(e)}\n")

CHAT_HISTORY = []

def handle_chat(query, active_app=""):
    try:
        # 1. Append User Message
        CHAT_HISTORY.append({"role": "user", "content": query})
        
        # 2. Limit history window (last 10 turns)
        if len(CHAT_HISTORY) > 10:
            CHAT_HISTORY.pop(0)

        # 3. Build Messages for OpenRouter
        messages = [
            {"role": "system", "content": "You are Context Assistant, a helpful AI that helps the user with their work. Be concise and friendly."}
        ]
        messages.extend(CHAT_HISTORY)
        
        # 4. Call Groq API
        try:
            response = requests.post(
                f"{GROQ_BASE_URL}/chat/completions",
                headers={
                    "Authorization": f"Bearer {GROQ_API_KEY}",
                    "Content-Type": "application/json"
                },
                json={
                    "model": CHAT_MODEL,
                    "messages": messages,
                    "max_tokens": 200,
                    "temperature": 0.7
                },
                timeout=30
            )
            
            response.raise_for_status()  # Raise error for bad status codes
            result = response.json()
            
            # Debug: Check response structure
            if 'choices' not in result:
                sys.stderr.write(f"ERROR: No 'choices' in response. Got keys: {list(result.keys())}\n")
                sys.stderr.write(f"Full response: {str(result)[:500]}\n")
                send_message("chat_response", f"API response error: {str(result)[:200]}")
                return
            
            answer = result['choices'][0]['message']['content'].strip()
            
            # 5. Append Assistant Message
            CHAT_HISTORY.append({"role": "assistant", "content": answer})
            
            send_message("chat_response", answer)
            
        except requests.exceptions.Timeout:
            send_message("chat_response", "Request timed out. Please try again.")
        except requests.exceptions.HTTPError as e:
            error_msg = str(e)
            if e.response is not None:
                try:
                    error_detail = e.response.json()
                    error_msg = f"API Error: {error_detail.get('error', {}).get('message', str(e))}"
                except:
                    pass
            send_message("chat_response", error_msg)
        except Exception as e:
            error_msg = str(e)
            sys.stderr.write(f"gen_error: {error_msg}\n")
            send_message("chat_response", f"Error: {error_msg[:200]}")

    except Exception as e:
         sys.stderr.write(f"chat_error: {str(e)}\n")

def query_index(query_text, active_app=""):
    try:
        if "files" not in db.table_names():
            return []
            
        tbl = db.open_table("files")
        query_vector = get_embedding(query_text)
        
        if not query_vector:
             return []

        # LanceDB search handles the vector dimension check
        results = tbl.search(query_vector).limit(20).to_pandas()
        
        if results.empty:
            return []
            
        current_time = time.time()
        
        # Decay: files from last 24h (86400s) get boost.
        results['_distance'] = results.get('_distance', 1.0) 
        results['age_days'] = (current_time - results['timestamp']) / 86400
        results['decay_factor'] = 1 / (1 + results['age_days'])
        
        # Context Boost
        results['context_boost'] = 1.0
        
        if active_app:
            app_lower = active_app.lower()
            if "code" in app_lower: 
                mask = results['path'].str.lower().str.endswith(('.py', '.js', '.json', '.ts', '.html', '.css'))
                results.loc[mask, 'context_boost'] = 1.2
            elif "chrome" in app_lower or "edge" in app_lower or "firefox" in app_lower:
                mask = results['path'].str.lower().str.endswith(('.md', '.pdf', '.txt'))
                results.loc[mask, 'context_boost'] = 1.2
        
        results['final_score'] = (1 / (1 + results['_distance'])) * results['decay_factor'] * results['context_boost']
        
        results = results.sort_values('final_score', ascending=False).head(5)
        
        return results[['path', 'content']].to_dict(orient='records')
    except Exception as e:
        sys.stderr.write(f"search_error: {str(e)}\n")
        return []

def identify_current_project():
    try:
        if "files" not in db.table_names():
            return

        tbl = db.open_table("files")
        
        df = tbl.to_pandas() 
        if df.empty:
            return
            
        recent_files = df.sort_values('timestamp', ascending=False).head(10)
        paths = recent_files['path'].tolist()
        
        folders = [os.path.basename(os.path.dirname(p)) for p in paths]
        common_folder = Counter(folders).most_common(1)
        
        tag = "General"
        if common_folder:
            tag = common_folder[0][0]
            
        send_message("project_tag", f"Project: {tag}")
        
    except Exception as e:
        sys.stderr.write(f"project_id_error: {str(e)}\n")

# %% bridge
def send_message(msg_type, data):
    msg = json.dumps({"type": msg_type, "data": data})
    sys.stdout.write(msg + "\n")
    sys.stdout.flush()

# %% message_handlers

# File tracking: file_id -> {path, indexed_at, status}
FILE_REGISTRY = {}

def handle_file_add(message):
    """Handle file import and indexing"""
    try:
        file_id = message.get('file_id')
        path = message.get('path')
        
        if not file_id or not path:
            send_error('file_add', 'Missing file_id or path')
            return
        
        # Register file
        FILE_REGISTRY[file_id] = {
            'path': path,
            'indexed_at': None,
            'status': 'indexing'
        }
        
        # Read and index content
        try:
            if os.path.isfile(path):
                with open(path, 'r', encoding='utf-8') as f:
                    content = f.read()
            elif os.path.isdir(path):
                # For folders, index all files recursively
                content = ""
                for root, dirs, files in os.walk(path):
                    for file in files:
                        if file.endswith(('.py', '.js', '.jsx', '.ts', '.tsx', '.txt', '.md')):
                            file_path = os.path.join(root, file)
                            try:
                                with open(file_path, 'r', encoding='utf-8') as f:
                                    content += f"\n\n# File: {file_path}\n" + f.read()
                            except:
                                pass
            else:
                send_indexed(file_id, 'error', 'Path not found')
                return
            
            # Get embedding and store
            vector = get_embedding(content[:5000])  # Limit content
            if not vector:
                send_indexed(file_id, 'error', 'Embedding failed')
                return
            
            data = [{
                "file_id": file_id,
                "path": path,
                "content": content[:2000],  # Store sample
                "vector": vector,
                "timestamp": float(time.time())
            }]
            
            # Add to database
            if "files" not in db.table_names():
                db.create_table("files", data)
            else:
                tbl = db.open_table("files")
                tbl.add(data)
            
            # Update registry
            FILE_REGISTRY[file_id]['indexed_at'] = time.time()
            FILE_REGISTRY[file_id]['status'] = 'indexed'
            
            send_indexed(file_id, 'indexed')
            
        except Exception as e:
            sys.stderr.write(f"index_content_error: {str(e)}\n")
            send_indexed(file_id, 'error', str(e))
            
    except Exception as e:
        sys.stderr.write(f"handle_file_add_error: {str(e)}\n")
        send_error('file_add', str(e))

def handle_file_remove(message):
    """Handle file removal from index"""
    try:
        file_id = message.get('file_id')
        
        if not file_id:
            send_error('file_remove', 'Missing file_id')
            return
        
        # Remove from registry
        if file_id in FILE_REGISTRY:
            del FILE_REGISTRY[file_id]
        
        # Remove from database
        if "files" in db.table_names():
            tbl = db.open_table("files")
            # Filter out the file_id
            tbl.delete(f"file_id = '{file_id}'")
        
        sys.stderr.write(f"File removed: {file_id}\n")
        
    except Exception as e:
        sys.stderr.write(f"handle_file_remove_error: {str(e)}\n")
        send_error('file_remove', str(e))

def handle_file_reindex(message):
    """Handle file re-indexing"""
    try:
        file_id = message.get('file_id')
        path = message.get('path')
        
        if not file_id or not path:
            send_error('file_reindex', 'Missing file_id or path')
            return
        
        # Remove old entry
        handle_file_remove({'file_id': file_id})
        
        # Re-add
        handle_file_add({
            'file_id': file_id,
            'path': path,
            'timestamp': time.time()
        })
        
    except Exception as e:
        sys.stderr.write(f"handle_file_reindex_error: {str(e)}\n")
        send_error('file_reindex', str(e))

def handle_search(message):
    """Handle semantic search"""
    try:
        query = message.get('query', '')
        results = query_index(query, message.get('active_app', ''))
        send_message("search_results", results)
    except Exception as e:
        sys.stderr.write(f"handle_search_error: {str(e)}\n")
        send_error('search', str(e))

# %% helper_messages

def send_indexed(file_id, status, error_msg=None):
    """Send file indexed confirmation"""
    data = {
        "file_id": file_id,
        "status": status,
        "timestamp": time.time()
    }
    if error_msg:
        data['error'] = error_msg
    send_message("file_indexed", data)

def send_error(context, error_msg):
    """Send error message"""
    send_message("error", {
        "context": context,
        "message": error_msg,
        "timestamp": time.time()
    })

def main():
    """Message-driven main loop"""
    sys.stderr.write("Python indexer started (message-driven mode)\n")
    
    while True:
        try:
            line = sys.stdin.readline()
            if not line:
                break
            
            line = line.strip()
            if not line:
                continue
                
            msg = json.loads(line)
            msg_type = msg.get('type')
            
            # Message dispatcher
            if msg_type == 'file_add':
                handle_file_add(msg)
                
            elif msg_type == 'file_remove':
                handle_file_remove(msg)
                
            elif msg_type == 'file_reindex':
                handle_file_reindex(msg)
            
            elif msg_type == 'chat':
                active_app = msg.get('active_app', "")
                handle_chat(msg['query'], active_app)
            
            elif msg_type == 'search':
                handle_search(msg)

            elif msg_type == 'summarize':
                generate_flash_answer(msg['query'], msg['path'])
            
            else:
                sys.stderr.write(f"Unknown message type: {msg_type}\n")
                
        except json.JSONDecodeError:
            sys.stderr.write("invalid_json_input\n")
        except Exception as e:
            sys.stderr.write(f"loop_error: {str(e)}\n")

if __name__ == "__main__":
    main()

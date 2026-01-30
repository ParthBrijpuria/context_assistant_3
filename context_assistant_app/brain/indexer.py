# %% imports
import sys
import json
import lancedb
import numpy as np
import ollama
import os
import time
from collections import Counter
import re

# %% config
# Store in a hidden folder in home dir or project dir? Prompt said ".context_data" local folder.
DB_PATH = os.path.join(os.path.dirname(__file__), '.context_data')
# embedder = SentenceTransformer('all-MiniLM-L6-v2') 
db = lancedb.connect(DB_PATH)

# Initialize table
# Schema: path (str), content (str), vector (vector(768)), timestamp (float)
# Note: nomic-embed-text is 768 dim usually
try:
    tbl = db.open_table("files")
except:
    pass 

# %% core_logic
def get_embedding(text):
    response = ollama.embeddings(model='nomic-embed-text', prompt=text)
    return response['embedding']

def add_to_index(path_str, content, timestamp=time.time()):
    try:
        if not content:
            return 
            
        vector = get_embedding(content)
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
                # If dimension mismatch (old 384 vs new 768), we might need to drop table being a hackathon app
                if "dimension mismatch" in str(e).lower():
                    # Decide to just drop and recreate for now or log error
                    sys.stderr.write("dimension_mismatch_resetting_db\n")
                    db.drop_table("files")
                    tbl = db.create_table("files", data)
                else:
                    raise e
            
        send_message("indexing_status", False)
        
        # Trigger project identification
        identify_current_project()
        
    except Exception as e:
        sys.stderr.write(f"index_error: {str(e)}\n")


def generate_flash_answer(query, path_str):
    try:
        # 1. Read the file (limit to 1000 chars)
        if not os.path.exists(path_str):
            return "File not found."
            
        with open(path_str, 'r', encoding='utf-8', errors='ignore') as f:
            content = f.read(1000)
            
        # 2. Prompt Phi-3
        prompt = f"Based on this file content, answer the query: '{query}' in exactly one short sentence.\n\nContent: {content}"
        
        response = ollama.generate(model='phi-3', prompt=prompt)
        answer = response['response']
        
        send_message("flash_summary", answer)
        
    except Exception as e:
        sys.stderr.write(f"rag_error: {str(e)}\n")

def query_index(query_text, active_app=""):
    try:
        if "files" not in db.table_names():
            return []
            
        tbl = db.open_table("files")
        query_vector = get_embedding(query_text)
        
        results = tbl.search(query_vector).limit(20).to_pandas()
        
        if results.empty:
            return []
            
        current_time = time.time()
        
        # Decay: files from last 24h (86400s) get boost.
        results['_distance'] = results.get('_distance', 1.0) # Fallback
        results['age_days'] = (current_time - results['timestamp']) / 86400
        results['decay_factor'] = 1 / (1 + results['age_days'])
        
        # Context Boost
        # 1.0 base
        results['context_boost'] = 1.0
        
        if active_app:
            app_lower = active_app.lower()
            if "code" in app_lower: # VS Code, etc
                # Boost code files
                mask = results['path'].str.lower().str.endswith(('.py', '.js', '.json', '.ts', '.html', '.css'))
                results.loc[mask, 'context_boost'] = 1.2
            elif "chrome" in app_lower or "edge" in app_lower or "firefox" in app_lower:
                # Boost docs
                mask = results['path'].str.lower().str.endswith(('.md', '.pdf', '.txt'))
                results.loc[mask, 'context_boost'] = 1.2
        
        results['final_score'] = (1 / (1 + results['_distance'])) * results['decay_factor'] * results['context_boost']
        
        # Sort by final_score descending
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
        
        # Get last 10 modified files (approximate via limit if we can't sort by time easily in search)
        # For now, just fetch all and sort in pandas (inefficient for large DB, fine for hackathon)
        df = tbl.to_pandas() 
        if df.empty:
            return
            
        recent_files = df.sort_values('timestamp', ascending=False).head(10)
        
        # Heuristic: Extract common words from filenames or path
        paths = recent_files['path'].tolist()
        
        # 1. Look for common folder
        folders = [os.path.basename(os.path.dirname(p)) for p in paths]
        common_folder = Counter(folders).most_common(1)
        
        tag = "General"
        if common_folder:
            tag = common_folder[0][0]
            
        # 2. Refine with content keywords (very simple)
        # In a real app we'd use LLM or TF-IDF on 'content'
        
        send_message("project_tag", f"Project: {tag}")
        
    except Exception as e:
        sys.stderr.write(f"project_id_error: {str(e)}\n")

# %% bridge
def send_message(msg_type, data):
    msg = json.dumps({"type": msg_type, "data": data})
    sys.stdout.write(msg + "\n")
    sys.stdout.flush()

def main():
    while True:
        try:
            line = sys.stdin.readline()
            if not line:
                break
            
            line = line.strip()
            if not line:
                continue
                
            msg = json.loads(line)
            
            if msg['type'] == 'file_change':
                # Notify UI indexing started
                send_message("indexing_status", True)
                add_to_index(msg['path'], msg.get('content', ''), msg.get('timestamp', time.time()))
                
            elif msg['type'] == 'search':
                active_app = msg.get('active_app', "")
                results = query_index(msg['query'], active_app)
                # Include query in result metadata or just pass it back?
                # Controller needs to trigger summarize.
                # Let's attach query to the first result for convenience if needed? 
                # Actually controller has the query logic now.
                send_message("search_results", results)

            elif msg['type'] == 'summarize':
                generate_flash_answer(msg['query'], msg['path'])
                
        except json.JSONDecodeError:
            sys.stderr.write("invalid_json_input\n")
        except Exception as e:
            sys.stderr.write(f"loop_error: {str(e)}\n")

if __name__ == "__main__":
    main()

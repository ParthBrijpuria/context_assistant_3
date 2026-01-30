// %% imports
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

// %% config
const python_executable = 'python'
const indexer_path = path.join(__dirname, '..', 'brain', 'indexer.py')

// %% helpers
const indexer_exists = () => {
    return fs.existsSync(indexer_path)
}

// %% core
const send_to_indexer = (file_path) => {
    if (!indexer_exists()) {
        console.error('indexer_not_found', indexer_path)
        return
    }

    const python_process = spawn(
        python_executable,
        [indexer_path, file_path],
        { stdio: ['ignore', 'pipe', 'pipe'] }
    )

    python_process.stdout.on('data', (data) => {
        console.log('indexer_output:', data.toString().trim())
    })

    python_process.stderr.on('data', (data) => {
        console.error('indexer_error:', data.toString().trim())
    })

    python_process.on('error', (error) => {
        console.error('python_spawn_failed', error.message)
    })

    python_process.on('close', (code) => {
        if (code !== 0) {
            console.error('indexer_exit_code', code)
        }
    })
}

// %% exports
module.exports = {
    send_to_indexer
}

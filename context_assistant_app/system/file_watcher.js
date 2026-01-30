// %% imports
const fs = require('fs')
const path = require('path')
const os = require('os')
const chokidar = require('chokidar')

// %% config
const documents_path = path.join(os.homedir(), 'Documents')
const event_log_path = path.join(__dirname, 'event_log.json')

// %% helpers
const load_event_log = () => {
    if (!fs.existsSync(event_log_path)) {
        return []
    }

    try {
        const raw_data = fs.readFileSync(event_log_path, 'utf-8')
        return JSON.parse(raw_data)
    } catch (error) {
        return []
    }
}

const write_event_log = (event_log) => {
    fs.writeFileSync(
        event_log_path,
        JSON.stringify(event_log, null, 2),
        'utf-8'
    )
}

const log_file_event = (file_path, event_type) => {
    const event_log = load_event_log()

    event_log.push({
        file_path,
        event_type,
        timestamp: new Date().toISOString()
    })

    write_event_log(event_log)
}

// %% watcher
const start_file_watcher = () => {
    const watcher = chokidar.watch(documents_path, {
        persistent: true,
        ignore_initial: true,
        depth: 10
    })

    watcher.on('add', (file_path) => {
        log_file_event(file_path, 'created')
    })

    watcher.on('change', (file_path) => {
        log_file_event(file_path, 'modified')
    })

    watcher.on('error', (error) => {
        console.error('file_watcher_error', error)
    })

    return watcher
}

// %% exports
module.exports = {
    start_file_watcher
}

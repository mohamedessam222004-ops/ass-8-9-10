// pm2: keeps the 3 servers running and restarts them after a crash or a reboot
module.exports = {
    apps: [
        { name: "api", cwd: "/opt/arrive/backend", script: "src/main.js", env: { NODE_ENV: "production" }, max_memory_restart: "400M" },
        { name: "admin-api", cwd: "/opt/arrive/backend", script: "src/admin-api/main.js", env: { NODE_ENV: "production" }, max_memory_restart: "300M" },
        {
            name: "ai",
            cwd: "/opt/arrive/ai-service",
            script: "venv/bin/uvicorn",
            args: "app.main:app --host 127.0.0.1 --port 8000",
            interpreter: "none",
            env: { GRAPH_SOURCE: "backup", BACKUP_PATH: "data/its_se.backup", APP_ENV: "production" }
        }
    ]
};

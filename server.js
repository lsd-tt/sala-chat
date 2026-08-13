const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Servir archivos estáticos
app.use(express.static(path.join(__dirname)));

// Almacenamiento
const nombresOcupados = new Set();
const usuarios = new Map(); // socket.id -> { nombre, connectedAt }
const historial = []; // Almacenar últimos 100 mensajes
const MAX_HISTORIAL = 100;

io.on('connection', (socket) => {
    console.log('🟢 Nuevo usuario conectado:', socket.id);

    // Enviar historial al nuevo usuario
    socket.emit('historial', historial);

    // Cuando un usuario intenta registrar su nombre
    socket.on('registrar', (nombre) => {
        // Validaciones
        if (!nombre || nombre.trim().length < 2) {
            socket.emit('registro_fallido', 'El nombre debe tener al menos 2 caracteres.');
            return;
        }
        if (nombre.trim().length > 20) {
            socket.emit('registro_fallido', 'El nombre no puede tener más de 20 caracteres.');
            return;
        }

        const nombreLimpio = nombre.trim();

        if (nombresOcupados.has(nombreLimpio)) {
            socket.emit('registro_fallido', `El nombre "${nombreLimpio}" ya está en uso.`);
            return;
        }

        // Registrar el nombre
        nombresOcupados.add(nombreLimpio);
        socket.nombre = nombreLimpio;
        usuarios.set(socket.id, {
            nombre: nombreLimpio,
            connectedAt: new Date()
        });

        // Confirmar registro
        socket.emit('registro_exitoso', nombreLimpio);

        // Notificar a todos
        io.emit('mensaje_sistema', {
            tipo: 'join',
            nombre: nombreLimpio,
            mensaje: `✨ ${nombreLimpio} se ha unido al chat.`,
            timestamp: new Date().toISOString()
        });

        // Enviar lista de usuarios
        io.emit('actualizar_usuarios', Array.from(nombresOcupados));
        
        console.log(`✅ ${nombreLimpio} registrado - Total: ${nombresOcupados.size}`);
    });

    // Cuando un usuario envía un mensaje
    socket.on('mensaje', (contenido) => {
        if (!socket.nombre) {
            socket.emit('mensaje_sistema', {
                tipo: 'error',
                nombre: 'Sistema',
                mensaje: '❌ No estás registrado. Por favor, elige un nombre.'
            });
            return;
        }

        const texto = contenido.trim();
        if (!texto) return;

        const mensajeData = {
            nombre: socket.nombre,
            mensaje: texto,
            timestamp: new Date().toISOString()
        };

        // Guardar en historial
        historial.push(mensajeData);
        if (historial.length > MAX_HISTORIAL) {
            historial.shift();
        }

        // Reenviar a todos
        io.emit('mensaje', mensajeData);
        console.log(`💬 ${socket.nombre}: ${texto}`);
    });

    // Cuando un usuario escribe (indicador de escritura)
    socket.on('escribiendo', (estaEscribiendo) => {
        if (socket.nombre) {
            socket.broadcast.emit('usuario_escribiendo', {
                nombre: socket.nombre,
                escribiendo: estaEscribiendo
            });
        }
    });

    // Cuando un usuario se desconecta
    socket.on('disconnect', () => {
        if (socket.nombre) {
            nombresOcupados.delete(socket.nombre);
            usuarios.delete(socket.id);

            io.emit('mensaje_sistema', {
                tipo: 'leave',
                nombre: socket.nombre,
                mensaje: `🚪 ${socket.nombre} ha abandonado el chat.`,
                timestamp: new Date().toISOString()
            });

            io.emit('actualizar_usuarios', Array.from(nombresOcupados));
            console.log(`🔴 ${socket.nombre} se fue - Total: ${nombresOcupados.size}`);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Chat anónimo corriendo en http://localhost:${PORT}`);
    console.log(`📊 Conectados: 0`);
});

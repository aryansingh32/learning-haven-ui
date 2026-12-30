import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { requestContext } from '../middleware/requestTracer';
import { redactSensitive } from '../middleware/adminLogging';

const traceFormat = winston.format((info) => {
    const context = requestContext.getStore();
    if (context) {
        info.requestId = context.requestId;
        if (context.userId) info.userId = context.userId;
    }
    return redactSensitive(info) as winston.Logform.TransformableInfo;
});

const logger = winston.createLogger({
    level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
    format: winston.format.combine(
        winston.format.errors({ stack: true }),
        traceFormat(),
        winston.format.timestamp(),
        winston.format.json()
    ),
    defaultMeta: { service: 'learning-haven-api' },
    transports: [
        new winston.transports.Console({
            format: winston.format.combine(
                winston.format.colorize(),
                winston.format.simple()
            ),
        }),
        new DailyRotateFile({
            filename: 'logs/error-%DATE%.log',
            datePattern: 'YYYY-MM-DD',
            level: 'error',
            maxFiles: '30d',
        }),
        new DailyRotateFile({
            filename: 'logs/combined-%DATE%.log',
            datePattern: 'YYYY-MM-DD',
            maxFiles: '14d',
        }),
    ],
});

export default logger;

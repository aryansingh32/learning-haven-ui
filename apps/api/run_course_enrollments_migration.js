const { Client } = require('pg');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config({ path: path.join(__dirname, '../../.env') });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
    console.error('Missing DATABASE_URL. Set DATABASE_URL in apps/api/.env or the environment before running this script.');
    process.exit(1);
}

async function runMigration() {
    const client = new Client({
        connectionString: connectionString,
    });

    try {
        await client.connect();
        console.log('Connected to database');

        const sqlPath = path.join(__dirname, 'migrate_course_enrollments.sql');
        const sql = fs.readFileSync(sqlPath, 'utf8');

        console.log('Running course enrollments migration...');
        await client.query(sql);
        console.log('Migration completed successfully');

    } catch (err) {
        console.error('Migration error', err);
    } finally {
        await client.end();
    }
}

runMigration();

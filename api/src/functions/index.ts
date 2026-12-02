import { Pool } from 'pg';
import { app } from '@azure/functions';
import { taxonomyHandler, schoolsHandler } from './taxonomy';
import { signupHandler } from './signup';
import { verifyHandler } from './verify';
import { loginHandler, logoutHandler, meHandler } from './sessions';

const db = new Pool({ connectionString: process.env.DATABASE_URL });
app.http('signup', { route: 'auth/signup', methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', handler: signupHandler(db) });
app.http('verify', { route: 'auth/verify', methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', handler: verifyHandler(db) });
app.http('login', { route: 'auth/login', methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', handler: loginHandler(db) });
app.http('logout', { route: 'auth/logout', methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', handler: logoutHandler(db) });
app.http('me', { route: 'me', methods: ['GET', 'OPTIONS'], authLevel: 'anonymous', handler: meHandler(db) });
app.http('taxonomy', { route: 'taxonomy', methods: ['GET', 'OPTIONS'], authLevel: 'anonymous', handler: taxonomyHandler(db) });
app.http('schools', { route: 'schools', methods: ['GET','OPTIONS'], authLevel: 'anonymous', handler: schoolsHandler(db) });

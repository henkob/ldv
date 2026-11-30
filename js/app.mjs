import {createLdvClient} from './supabase-client.mjs?v=3.220';
import {initParticipantAuth} from './participant-auth.mjs?v=3.214';
import {initZoo} from './zoo.mjs';
import {initParticipants} from './participants.mjs?v=3.219';
import {initRooms} from './rooms.mjs';
import {initProfile} from './profile.mjs';
import './logo-animation.mjs';

const c = createLdvClient({auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const updateZooMenu = initZoo({c});
const participants = initParticipants({c});
initRooms({c, ...participants});
const profile = initProfile({c});
const checkGate = initParticipantAuth({c, updateZooMenu, ...profile});

await checkGate();
profile.loadHeaderProfilePhoto();

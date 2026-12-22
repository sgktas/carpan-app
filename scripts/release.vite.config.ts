import path from 'path';
import {mergeConfig} from 'vite';
import base from '../vite.config';

// config/ holds no .env file, so a private value in a local .env can never enter a release build.
export default mergeConfig(base,{envDir:path.resolve(__dirname,'../config')});

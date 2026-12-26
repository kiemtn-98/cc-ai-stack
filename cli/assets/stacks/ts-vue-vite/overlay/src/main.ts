// First, so errors raised while the rest loads are reported.
import { observeApp } from './observability';
import './i18n/start';
import { createApp } from 'vue';
import App from './App.vue';
import './style.css';

const app = createApp(App);
observeApp(app);
app.mount('#app');

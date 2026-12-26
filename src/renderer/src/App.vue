<script setup lang="ts">
import { onMounted, ref } from 'vue'
import Panel from './views/Panel.vue'
import Settings from './views/Settings.vue'

const view = ref<'panel' | 'settings'>('panel')

onMounted(() => {
  const hash = window.location.hash || ''
  view.value = hash.includes('settings') ? 'settings' : 'panel'
})
</script>

<template>
  <Settings v-if="view === 'settings'" />
  <Panel v-else />
</template>

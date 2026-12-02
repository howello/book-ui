<template>
  <view class="mobile-cover" :class="{ 'has-image': image }" aria-hidden="true">
    <AppImage v-if="image" :src="image" mode="aspectFill" fill />
    <template v-else>
      <text>{{ node.title }}</text><view class="cover-sun" /><view class="cover-hill" /><view class="cover-field" />
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppImage from './AppImage.vue'
import { coverImage } from '../shared/covers'
import type { BookNode } from '../shared/types'

const props = defineProps<{ node: BookNode }>()
const image = computed(() => coverImage(props.node))
</script>

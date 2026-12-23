<script setup lang="ts">
const { language, setLanguage, t } = useAlmsLocale()
</script>
<template>
  <div
    class="flex shrink-0 items-center gap-0.5 rounded-lg border border-default p-0.5"
    role="group"
    :aria-label="t('Language')"
    dir="ltr"
  >
    <UButton
      data-testid="language-en"
      size="xs"
      color="neutral"
      :variant="language === 'en' ? 'solid' : 'ghost'"
      :aria-pressed="language === 'en'"
      :aria-label="t('Switch to English')"
      @click="setLanguage('en')"
      >EN</UButton
    >
    <UButton
      data-testid="language-ur"
      size="xs"
      color="neutral"
      :variant="language === 'ur' ? 'solid' : 'ghost'"
      :aria-pressed="language === 'ur'"
      :aria-label="t('Switch to Urdu')"
      lang="ur"
      @click="setLanguage('ur')"
      >اردو</UButton
    >
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import OptionsSection from "./OptionsSection.vue";
import PlaygroundTooltip from "./PlaygroundTooltip.vue";
import { isStockModified, stockBadgeTitle } from "./optionSections";
import { useI18n } from "./useI18n";

/** "Stock & Modules": the modules the cook already has on hand. */
const props = defineProps<{
	open: boolean;
	availableImports?: { uri: string; specifier: string; binding: string }[];
	stockedUris?: Set<string>;
}>();

const emit = defineEmits<{
	toggle: [];
	"toggle-stock": [uri: string];
}>();

const { t } = useI18n();

const modified = computed(() => isStockModified(props.stockedUris));
const badgeTitle = computed(() => stockBadgeTitle(props.stockedUris, t.value));

function resetSection() {
	if (props.stockedUris) {
		for (const uri of [...props.stockedUris]) {
			emit("toggle-stock", uri);
		}
	}
}
</script>

<template>
  <OptionsSection
    :title="t.playground.sections.stock"
    :open="open"
    :modified="modified"
    :badge-title="badgeTitle"
    @toggle="emit('toggle')"
    @reset="resetSection"
  >
    <label class="option-item" v-for="imp in props.availableImports" :key="imp.uri">
      <input
        type="checkbox"
        :checked="props.stockedUris?.has(imp.uri) ?? false"
        @change="emit('toggle-stock', imp.uri)"
      />
      <div class="option-text">
        <div class="studio-label-row">
          <span class="option-name">{{ imp.specifier }}</span>
          <PlaygroundTooltip :text="t.playground.help.stockItem" />
        </div>
        <span class="option-desc">{{ t.playground.options.stockDesc }}</span>
      </div>
    </label>
  </OptionsSection>
</template>

<style scoped src="./optionsFields.css"></style>

<style scoped src="./optionsChoices.css"></style>

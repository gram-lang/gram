<script setup lang="ts">
import { computed, useId } from "vue";
import type { ClockMode, TemperatureUnit } from "@gram-lang/renderer";
import GramSelect from "./GramSelect.vue";
import OptionsSection from "./OptionsSection.vue";
import PlaygroundTooltip from "./PlaygroundTooltip.vue";
import { isDisplayModified, resetDisplay } from "./optionSections";
import { settingChoices } from "./settingLabels";
import type { PlaygroundOptions } from "./settingsStorage";
import { useI18n } from "./useI18n";

/** "Display": the comments of the recipe, the quantities in its steps, the clock, the unit of the temperatures. */
const props = defineProps<{
	open: boolean;
	options: PlaygroundOptions;
}>();

const emit = defineEmits<{
	toggle: [];
	"update:options": [options: PlaygroundOptions];
}>();

const { t } = useI18n();

const modified = computed(() => isDisplayModified(props.options));

const clockId = useId();
const clockOptions = computed(() => settingChoices("clock", t.value));

const temperatureUnitId = useId();
const temperatureUnitOptions = computed(() =>
	settingChoices("temperatureUnit", t.value),
);

// The comments of the recipe: shown unless this is switched off.
const showComments = computed({
	get: () => props.options.comments !== "hide",
	set: (val) =>
		emit("update:options", {
			...props.options,
			comments: val ? "show" : "hide",
		}),
});

// The quantities written in the text of the steps: shown unless switched off.
const showStepQuantities = computed({
	get: () => props.options.stepQuantities !== "hide",
	set: (val) =>
		emit("update:options", {
			...props.options,
			stepQuantities: val ? "show" : "hide",
		}),
});
</script>

<template>
  <OptionsSection
    :title="t.playground.sections.display"
    :open="open"
    :modified="modified"
    @toggle="emit('toggle')"
    @reset="emit('update:options', resetDisplay(props.options))"
  >
    <label class="option-item">
      <input type="checkbox" v-model="showComments" />
      <div class="option-text">
        <div class="studio-label-row">
          <span class="option-name">{{ t.playground.options.showComments }}</span>
          <PlaygroundTooltip :text="t.playground.help.comments" />
        </div>
        <span class="option-desc">{{ t.playground.options.commentsDesc }}</span>
      </div>
    </label>

    <label class="option-item">
      <input type="checkbox" v-model="showStepQuantities" />
      <div class="option-text">
        <div class="studio-label-row">
          <span class="option-name">{{ t.playground.options.showStepQuantities }}</span>
          <PlaygroundTooltip :text="t.playground.help.stepQuantities" />
        </div>
        <span class="option-desc">{{ t.playground.options.stepQuantitiesDesc }}</span>
      </div>
    </label>

    <div class="studio-field">
      <div class="studio-label-row">
        <label class="studio-label" :for="clockId">{{ t.playground.options.clock }}</label>
        <PlaygroundTooltip :text="t.playground.help.clock" />
      </div>
      <GramSelect
        block
        :id="clockId"
        :model-value="props.options.clock"
        :options="clockOptions"
        @update:model-value="(value: string) => emit('update:options', { ...props.options, clock: value as ClockMode })"
      />
    </div>

    <div class="studio-field">
      <div class="studio-label-row">
        <label class="studio-label" :for="temperatureUnitId">{{ t.playground.options.temperatureUnit }}</label>
        <PlaygroundTooltip :text="t.playground.help.temperatureUnit" />
      </div>
      <GramSelect
        block
        :id="temperatureUnitId"
        :model-value="props.options.temperatureUnit"
        :options="temperatureUnitOptions"
        @update:model-value="(value: string) => emit('update:options', { ...props.options, temperatureUnit: value as TemperatureUnit })"
      />
    </div>
  </OptionsSection>
</template>

<style scoped src="./optionsFields.css"></style>

<style scoped src="./optionsChoices.css"></style>

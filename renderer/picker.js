'use strict';

const $city = document.getElementById('city');
const $district = document.getElementById('district');
const $save = document.getElementById('save');
const $msg = document.getElementById('msg');

function say(text, isError) {
  $msg.textContent = text || '';
  $msg.classList.toggle('error', !!isError);
}

function fill(select, list, selectedId) {
  select.replaceChildren(...list.map((it) => {
    const o = document.createElement('option');
    o.value = it.id;
    o.textContent = it.name;
    return o;
  }));
  if (selectedId && list.some((it) => it.id === selectedId)) select.value = selectedId;
  select.disabled = false;
}

async function loadDistricts(cityId, selectedId) {
  $district.disabled = true;
  $save.disabled = true;
  say('İlçeler yükleniyor…');
  try {
    fill($district, await window.ezan.districts(cityId), selectedId);
    say('');
    $save.disabled = false;
  } catch {
    say('İlçeler alınamadı. İnternet bağlantınızı kontrol edin.', true);
  }
}

async function init() {
  try {
    const [cities, current] = await Promise.all([window.ezan.cities(), window.ezan.location()]);
    fill($city, cities, current?.cityId || cities.find((c) => c.name === 'İstanbul')?.id);
    await loadDistricts($city.value, current?.districtId);
  } catch {
    $city.replaceChildren(new Option('Liste alınamadı', ''));
    say('İller alınamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.', true);
  }
}

$city.addEventListener('change', () => loadDistricts($city.value));

$save.addEventListener('click', async () => {
  $save.disabled = true;
  try {
    await window.ezan.save({
      cityId: $city.value,
      cityName: $city.selectedOptions[0].textContent,
      districtId: $district.value,
      districtName: $district.selectedOptions[0].textContent,
    });
  } catch {
    say('Kaydedilemedi.', true);
    $save.disabled = false;
  }
});

document.getElementById('cancel').addEventListener('click', () => window.ezan.close());

init();

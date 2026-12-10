import "./ambientGarden.css";
import "./galleryPage.css";
import { listGardens } from "./gardenGallery.js";

const status = document.getElementById("garden-gallery-status");
const works = document.getElementById("garden-works");
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });

try {
  const gardens = await listGardens();
  status.textContent = gardens.length ? "" : "Your saved gardens will appear here.";
  for (const { image, savedAt } of gardens) {
    const figure = document.createElement("figure");
    const picture = document.createElement("img");
    const caption = document.createElement("figcaption");
    const time = document.createElement("time");
    picture.src = URL.createObjectURL(image);
    picture.alt = "Saved Covert Garden";
    picture.loading = "lazy";
    time.dateTime = new Date(savedAt).toISOString();
    time.textContent = dateFormat.format(savedAt);
    caption.append(time);
    figure.append(picture, caption);
    works.append(figure);
  }
} catch {
  status.textContent = "Could not open the gallery.";
}

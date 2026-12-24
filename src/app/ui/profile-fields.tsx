import type { publicProfile } from "@/auth/accounts";
import { ALLERGENS, CITIES, type Diet } from "@/domain";

export type Profile = ReturnType<typeof publicProfile>;

const DIET_NAMES: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};

/** The profile part of the sign-up form and of the profile form. */
export function ProfileFields({ profile }: { profile?: Profile }) {
  const other = profile?.allergens.filter((name) => !(ALLERGENS as readonly string[]).includes(name));
  return (
    <>
      <div className="field-row">
        <label>
          City
          <select name="city" defaultValue={profile?.city ?? "Bengaluru"}>
            {CITIES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select>
        </label>
        <label>
          Diet
          <select name="diet" defaultValue={profile?.diet ?? "veg"}>
            {Object.entries(DIET_NAMES).map(([diet, name]) => (
              <option key={diet} value={diet}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Delivery address
        <input name="address" required minLength={5} maxLength={200} defaultValue={profile?.address} />
      </label>
      <fieldset>
        <legend>Allergies</legend>
        <div className="checks">
          {ALLERGENS.map((name) => (
            <label key={name}>
              <input
                type="checkbox"
                name="allergens"
                value={name}
                defaultChecked={profile?.allergens.includes(name)}
              />
              {name.replace("_", " ")}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field-row">
        <label>
          Other allergies
          <input name="otherAllergens" placeholder="sesame, mustard" defaultValue={other?.join(", ")} />
        </label>
        <label>
          Usual budget (₹)
          <input name="budget" type="number" min={1} max={100000} defaultValue={profile?.budget ?? ""} />
        </label>
      </div>
    </>
  );
}

/** Turns the form into the JSON that the API expects. */
export function readProfileFields(form: FormData) {
  const others = String(form.get("otherAllergens") ?? "").split(",");
  return {
    city: form.get("city"),
    diet: form.get("diet"),
    address: form.get("address"),
    allergens: [...form.getAll("allergens"), ...others.map((name) => name.trim()).filter(Boolean)],
    budget: form.get("budget") ? Number(form.get("budget")) : null,
  };
}

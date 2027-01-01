import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Field, Values } from "./ui";

// One interrupted library edit per owner. Never cache client records, Personal
// results or form responses. A later workspace revision invalidates the edit.
export function templateDraft(
  owner: string,
  revision: number,
  template: string,
) {
  const key = "coach:template:v1:" + owner;
  return {
    async read(fields: Field[]): Promise<Values | undefined> {
      const raw = await AsyncStorage.getItem(key);
      if (!raw) return;
      const stored = JSON.parse(raw);
      if (
        stored?.revision !== revision ||
        stored?.template !== template ||
        !(stored.expires > Date.now()) ||
        !stored.values
      )
        return;
      const values: Values = {};
      for (const f of fields) {
        const value = stored.values[f.key];
        if (
          typeof value !== "string" ||
          (f.choices && !f.choices.includes(value))
        )
          return;
        values[f.key] = value;
      }
      return values;
    },
    write(values: Values) {
      return AsyncStorage.setItem(
        key,
        JSON.stringify({
          template,
          revision,
          values,
          expires: Date.now() + 86400000,
        }),
      );
    },
    clear() {
      return AsyncStorage.removeItem(key);
    },
  };
}

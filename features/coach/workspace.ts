import { newClient, uid, type Workspace } from "./model";

// A workspace belongs to an explicitly provisioned account. Only this client
// can use the signed-in account's Personal history.
export function createWorkspace(ownerName: string): Workspace {
  const forms = [
    {
      id: uid(),
      title: "Getting started",
      questions: [
        "What would you like to achieve? *",
        "Any health conditions, injuries or movements to avoid? *",
        "Training history, sports and current activity",
        "Equipment and weekly availability",
        "Lifestyle and recovery",
        "Emergency contact",
      ],
    },
    {
      id: uid(),
      title: "Weekly reflection",
      questions: [
        "How did training feel this week? *",
        "How was your sleep and energy?",
        "What would you like to change?",
      ],
    },
  ];
  const self = newClient(ownerName, "In person", "", forms[0]);
  return {
    version: 2,
    clients: [{ ...self, id: "self", status: "Active" }],
    forms,
    plans: [],
    programmes: [],
    slots: [],
  };
}

import { Task } from '../logic';

export interface Analysis {
    overallFeedback?: string;
    overallMatchPercentage?: number;
    tasks?: Task[];
    confidence?: number;
    expertProfile?: string;
    /** Aufgaben, deren Punkte oder Feedback die Lehrkraft geaendert hat, seit das
     *  Gesamtfeedback geschrieben wurde — s. `lib/gesamtfeedback.ts`. */
    geaendertNachGesamtfeedback?: string[];
}

export interface StudentResult {
    studentFirstName?: string;
    studentLastName?: string;
    studentName: string;
    analysis: Analysis;
    grade?: string;
}
